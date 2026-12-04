// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// App lock (fork-only feature).
//
// Keeps the main window hidden until a PIN is entered in a small, separate
// lock window. The app locks on startup, when the main window is hidden
// (closed to tray), when the OS session locks or suspends, after a period of
// system inactivity, and on demand.
//
// Note: this is an access gate for the UI, not encryption. The message
// database on disk is protected exactly as in upstream Signal Desktop.

import { ipcMain, powerMonitor } from 'electron';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createLogger } from '../ts/logging/log.std.ts';
import * as Errors from '../ts/types/errors.std.ts';
import type {
  AppLockResultType,
  AppLockStateType,
} from '../ts/windows/applock/types.std.ts';

const log = createLogger('AppLock');

const CONFIG_FILE_NAME = 'app-lock.json';
const MIN_PIN_LENGTH = 4;
const MAX_PIN_LENGTH = 128;
const DEFAULT_TIMEOUT_MINUTES = 5;
const MAX_TIMEOUT_MINUTES = 24 * 60;
const IDLE_CHECK_INTERVAL_MS = 5 * 1000;

// Attempts allowed before delays kick in, and the delay bounds after that.
const FREE_ATTEMPTS = 5;
const BASE_DELAY_MS = 30 * 1000;
const MAX_DELAY_MS = 15 * 60 * 1000;

const SCRYPT_KEY_LENGTH = 32;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

type StoredConfigType = {
  salt: string;
  hash: string;
  // 0 disables the inactivity lock
  timeoutMinutes: number;
  failedAttempts: number;
  retryNotBefore: number;
};

export type AppLockOptionsType = Readonly<{
  userDataPath: string;
  // Creates the lock window without loading its page
  createLockWindow: () => Promise<BrowserWindow>;
  loadLockWindow: (window: BrowserWindow) => Promise<void>;
  // When true (for example during a call) the inactivity lock is postponed
  shouldPostponeIdleLock: () => boolean;
  // Called when the lock window is dismissed without unlocking
  onLockWindowDismissed: () => void;
}>;

function derive(
  pin: string,
  salt: Buffer<ArrayBuffer>
): Promise<Buffer<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    scrypt(
      pin.normalize('NFKC'),
      salt,
      SCRYPT_KEY_LENGTH,
      SCRYPT_OPTIONS,
      (error, key) => {
        if (error) {
          reject(error);
        } else {
          resolve(key);
        }
      }
    );
  });
}

function isValidPin(pin: unknown): pin is string {
  return (
    typeof pin === 'string' &&
    pin.length >= MIN_PIN_LENGTH &&
    pin.length <= MAX_PIN_LENGTH
  );
}

function normalizeTimeout(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  const rounded = Math.round(value);
  if (rounded < 0 || rounded > MAX_TIMEOUT_MINUTES) {
    return undefined;
  }
  return rounded;
}

export class AppLock {
  readonly #options: AppLockOptionsType;
  readonly #configPath: string;

  #config: StoredConfigType | undefined;
  #locked = true;
  #mainWindow: BrowserWindow | undefined;
  #showMainWindow: (() => void) | undefined;
  #lockWindow: BrowserWindow | undefined;
  #lockWindowPromise: Promise<void> | undefined;
  #showMainOnUnlock = false;
  #busy = false;

  constructor(options: AppLockOptionsType) {
    this.#options = options;
    this.#configPath = join(options.userDataPath, CONFIG_FILE_NAME);
    this.#config = this.#load();

    ipcMain.handle('app-lock:get-state', event => {
      this.#assertSender(event);
      return this.#getState();
    });
    ipcMain.handle('app-lock:unlock', (event, pin: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#unlock(pin));
    });
    ipcMain.handle(
      'app-lock:setup',
      (event, pin: unknown, timeoutMinutes: unknown) => {
        this.#assertSender(event);
        return this.#exclusive(() => this.#setup(pin, timeoutMinutes));
      }
    );
    ipcMain.handle(
      'app-lock:change',
      (
        event,
        currentPin: unknown,
        newPin: unknown,
        timeoutMinutes: unknown
      ) => {
        this.#assertSender(event);
        return this.#exclusive(() =>
          this.#change(currentPin, newPin, timeoutMinutes)
        );
      }
    );

    powerMonitor.on('lock-screen', () => this.lock('os-lock-screen'));
    powerMonitor.on('suspend', () => this.lock('os-suspend'));

    setInterval(() => this.#checkIdle(), IDLE_CHECK_INTERVAL_MS).unref();
  }

  isLocked(): boolean {
    return this.#locked;
  }

  // Routes every attempt to show the main window through the lock.
  attachMainWindow(window: BrowserWindow): void {
    this.#mainWindow = window;

    const show = window.show.bind(window);
    const showInactive = window.showInactive.bind(window);
    const restore = window.restore.bind(window);
    const hide = window.hide.bind(window);

    this.#showMainWindow = show;

    const gate = (original: () => void) => () => {
      if (this.#locked) {
        this.#showMainOnUnlock = true;
        this.#showLockWindow();
        return;
      }
      original();
    };

    // oxlint-disable-next-line no-param-reassign
    window.show = gate(show);
    // oxlint-disable-next-line no-param-reassign
    window.showInactive = gate(showInactive);
    // oxlint-disable-next-line no-param-reassign
    window.restore = gate(restore);

    // Safety net for any path that makes the window visible without going
    // through the methods above.
    window.on('show', () => {
      if (this.#locked) {
        log.warn('main window shown while locked; hiding it again');
        hide();
        this.#showMainOnUnlock = true;
        this.#showLockWindow();
      }
    });

    // Closing to tray locks the app, so reopening it requires the PIN.
    window.on('hide', () => {
      if (!this.#locked) {
        this.lock('main-window-hidden', { showLockWindow: false });
      }
    });

    window.on('closed', () => {
      if (this.#mainWindow === window) {
        this.#mainWindow = undefined;
        this.#showMainWindow = undefined;
      }
    });
  }

  lock(reason: string, { showLockWindow = true } = {}): void {
    if (this.#locked) {
      return;
    }
    log.info(`locking (${reason})`);
    this.#locked = true;

    const window = this.#mainWindow;
    const wasVisible = window != null && window.isVisible();
    this.#showMainOnUnlock = wasVisible;

    if (window && wasVisible) {
      window.webContents.send('set-media-playback-disabled', true);
      if (window.isFullScreen()) {
        window.once('leave-full-screen', () => {
          if (this.#locked) {
            window.hide();
          }
        });
        window.setFullScreen(false);
      } else {
        window.hide();
      }
    }

    if (showLockWindow && wasVisible) {
      this.#showLockWindow({ inactive: true });
    }
  }

  #checkIdle(): void {
    const config = this.#config;
    if (this.#locked || !config || config.timeoutMinutes <= 0) {
      return;
    }
    if (powerMonitor.getSystemIdleTime() < config.timeoutMinutes * 60) {
      return;
    }
    if (this.#options.shouldPostponeIdleLock()) {
      return;
    }
    this.lock('inactivity');
  }

  #showLockWindow({ inactive = false } = {}): void {
    const existing = this.#lockWindow;
    if (existing) {
      if (existing.isMinimized()) {
        existing.restore();
      }
      existing.show();
      existing.focus();
      return;
    }
    if (this.#lockWindowPromise) {
      return;
    }

    this.#lockWindowPromise = (async () => {
      try {
        const window = await this.#options.createLockWindow();
        // Registered before loading: the page talks to us as soon as it runs
        this.#lockWindow = window;

        window.on('closed', () => {
          if (this.#lockWindow !== window) {
            return;
          }
          this.#lockWindow = undefined;
          if (this.#locked) {
            this.#showMainOnUnlock = false;
            this.#options.onLockWindowDismissed();
          }
        });

        await this.#options.loadLockWindow(window);

        if (this.#lockWindow !== window) {
          // Closed or replaced while loading
        } else if (!this.#locked) {
          this.#closeLockWindow();
        } else if (inactive) {
          window.showInactive();
        } else {
          window.show();
        }
      } catch (error) {
        log.error('failed to create lock window', Errors.toLogFormat(error));
        this.#closeLockWindow();
      } finally {
        this.#lockWindowPromise = undefined;
      }
    })();
  }

  #closeLockWindow(): void {
    const window = this.#lockWindow;
    this.#lockWindow = undefined;
    if (window && !window.isDestroyed()) {
      window.destroy();
    }
  }

  #assertSender(event: IpcMainInvokeEvent): void {
    const window = this.#lockWindow;
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents
    ) {
      throw new Error('AppLock: request from unexpected sender');
    }
  }

  async #exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.#busy) {
      throw new Error('AppLock: request already in progress');
    }
    this.#busy = true;
    try {
      return await fn();
    } finally {
      this.#busy = false;
    }
  }

  #getState(): AppLockStateType {
    const config = this.#config;
    return {
      mode: config ? 'unlock' : 'setup',
      retryAfterMs: this.#getRetryAfterMs(),
      timeoutMinutes: config?.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES,
      minPinLength: MIN_PIN_LENGTH,
    };
  }

  #getRetryAfterMs(): number {
    const config = this.#config;
    if (!config) {
      return 0;
    }
    const remaining = config.retryNotBefore - Date.now();
    // Guard against the clock having been moved backwards
    return Math.max(0, Math.min(remaining, MAX_DELAY_MS));
  }

  // Checks the PIN and keeps the failed-attempt bookkeeping up to date.
  async #verify(pin: unknown): Promise<AppLockResultType> {
    const config = this.#config;
    if (!config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }

    const retryAfterMs = this.#getRetryAfterMs();
    if (retryAfterMs > 0) {
      return { ok: false, reason: 'throttled', retryAfterMs };
    }

    if (typeof pin !== 'string' || pin.length > MAX_PIN_LENGTH) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    const expected = Buffer.from(config.hash, 'base64');
    const actual = await derive(pin, Buffer.from(config.salt, 'base64'));
    const matches =
      expected.length === actual.length && timingSafeEqual(expected, actual);

    if (matches) {
      if (config.failedAttempts !== 0 || config.retryNotBefore !== 0) {
        this.#save({ ...config, failedAttempts: 0, retryNotBefore: 0 });
      }
      return { ok: true };
    }

    const failedAttempts = config.failedAttempts + 1;
    const delay =
      failedAttempts < FREE_ATTEMPTS
        ? 0
        : Math.min(
            BASE_DELAY_MS * 2 ** Math.min(failedAttempts - FREE_ATTEMPTS, 10),
            MAX_DELAY_MS
          );
    this.#save({
      ...config,
      failedAttempts,
      retryNotBefore: delay > 0 ? Date.now() + delay : 0,
    });
    log.warn(`wrong PIN (failed attempts: ${failedAttempts})`);
    return { ok: false, reason: 'wrong-pin', retryAfterMs: delay };
  }

  async #unlock(pin: unknown): Promise<AppLockResultType> {
    const result = await this.#verify(pin);
    if (result.ok) {
      this.#finishUnlock();
    }
    return result;
  }

  async #setup(
    pin: unknown,
    timeoutMinutes: unknown
  ): Promise<AppLockResultType> {
    const timeout = normalizeTimeout(timeoutMinutes);
    // Setting up is only possible while no PIN exists
    if (this.#config || !isValidPin(pin) || timeout == null) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    await this.#setPin(pin, timeout);
    log.info('PIN configured');
    this.#finishUnlock();
    return { ok: true };
  }

  async #change(
    currentPin: unknown,
    newPin: unknown,
    timeoutMinutes: unknown
  ): Promise<AppLockResultType> {
    const timeout = normalizeTimeout(timeoutMinutes);
    const keepPin = newPin == null || newPin === '';
    if (timeout == null || (!keepPin && !isValidPin(newPin))) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    const result = await this.#verify(currentPin);
    if (!result.ok) {
      return result;
    }

    if (keepPin) {
      const config = this.#config;
      if (config) {
        this.#save({ ...config, timeoutMinutes: timeout });
      }
    } else {
      await this.#setPin(newPin, timeout);
    }
    log.info('lock settings changed');
    this.#finishUnlock();
    return { ok: true };
  }

  async #setPin(pin: string, timeoutMinutes: number): Promise<void> {
    const salt = randomBytes(16);
    const hash = await derive(pin, salt);
    this.#save({
      salt: salt.toString('base64'),
      hash: hash.toString('base64'),
      timeoutMinutes,
      failedAttempts: 0,
      retryNotBefore: 0,
    });
  }

  #finishUnlock(): void {
    log.info('unlocked');
    this.#locked = false;
    this.#closeLockWindow();

    const shouldShow = this.#showMainOnUnlock;
    this.#showMainOnUnlock = false;
    if (shouldShow) {
      this.#showMainWindow?.();
    }
  }

  #load(): StoredConfigType | undefined {
    let text: string;
    try {
      text = readFileSync(this.#configPath, 'utf8');
    } catch (error) {
      if (
        typeof error === 'object' &&
        error != null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return undefined;
      }
      throw error;
    }

    // A present but unreadable file must not silently fall back to "no PIN",
    // so anything unexpected here is fatal.
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed == null) {
      throw new Error('AppLock: malformed config file');
    }
    const { salt, hash, timeoutMinutes, failedAttempts, retryNotBefore } =
      parsed as Record<string, unknown>;
    if (typeof salt !== 'string' || typeof hash !== 'string') {
      throw new Error('AppLock: malformed config file');
    }
    return {
      salt,
      hash,
      timeoutMinutes:
        normalizeTimeout(timeoutMinutes) ?? DEFAULT_TIMEOUT_MINUTES,
      failedAttempts:
        typeof failedAttempts === 'number' && failedAttempts > 0
          ? Math.floor(failedAttempts)
          : 0,
      retryNotBefore: typeof retryNotBefore === 'number' ? retryNotBefore : 0,
    };
  }

  #save(config: StoredConfigType): void {
    writeFileSync(this.#configPath, `${JSON.stringify(config, null, 2)}\n`, {
      mode: 0o600,
    });
    this.#config = config;
  }
}
