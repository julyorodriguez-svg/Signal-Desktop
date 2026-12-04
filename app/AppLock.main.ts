// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// App lock (fork-only feature).
//
// Keeps the main window hidden until the user proves who they are in a small,
// separate lock window: with a secret (a numeric PIN or a password) and,
// optionally, with OS verification such as Windows Hello. The app locks on
// startup, when the main window is hidden (closed to tray), when the OS
// session locks or suspends, after a period of system inactivity, and on
// demand.
//
// The lock window is also where the user picks which icon set the app wears
// (window, taskbar and tray).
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
import {
  DEFAULT_APP_LOCK_ICON_ID,
  isAppLockIconId,
} from '../ts/windows/applock/icons.std.ts';
import type { AppLockIconIdType } from '../ts/windows/applock/icons.std.ts';
import type {
  AppLockResultType,
  AppLockSecretKindType,
  AppLockSettingsType,
  AppLockStateType,
} from '../ts/windows/applock/types.std.ts';

const log = createLogger('AppLock');

const CONFIG_FILE_NAME = 'app-lock.json';
const MIN_LENGTH: Readonly<Record<AppLockSecretKindType, number>> = {
  pin: 4,
  password: 8,
};
const MAX_SECRET_LENGTH = 128;
const MAX_OS_AUTH_MESSAGE_LENGTH = 200;
const OS_AUTH_AVAILABILITY_TIMEOUT_MS = 3 * 1000;
const MIN_LOCK_WINDOW_HEIGHT = 200;
const MAX_LOCK_WINDOW_HEIGHT = 800;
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
  secretKind: AppLockSecretKindType;
  // Whether OS verification is accepted in place of the secret
  osAuth: boolean;
  iconId: AppLockIconIdType;
  // 0 disables the inactivity lock
  timeoutMinutes: number;
  failedAttempts: number;
  retryNotBefore: number;
};

export type AppLockOsAuthType = Readonly<{
  isAvailable: () => Promise<boolean>;
  // Resolves to true only if the OS verified the user. `message` is shown by
  // the OS in its dialog.
  verify: (message: string) => Promise<boolean>;
}>;

export type AppLockOptionsType = Readonly<{
  userDataPath: string;
  osAuth: AppLockOsAuthType;
  // Creates the lock window without loading its page
  createLockWindow: () => Promise<BrowserWindow>;
  loadLockWindow: (window: BrowserWindow) => Promise<void>;
  // When true (for example during a call) the inactivity lock is postponed
  shouldPostponeIdleLock: () => boolean;
  // Called when the lock window is dismissed without unlocking
  onLockWindowDismissed: () => void;
  // Called when the user picks a different icon set
  onIconChanged: (iconId: AppLockIconIdType) => void;
}>;

function derive(
  secret: string,
  salt: Buffer<ArrayBuffer>
): Promise<Buffer<ArrayBuffer>> {
  return new Promise((resolve, reject) => {
    scrypt(
      secret.normalize('NFKC'),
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

function isSecretKind(value: unknown): value is AppLockSecretKindType {
  return value === 'pin' || value === 'password';
}

function isValidSecret(kind: AppLockSecretKindType, secret: string): boolean {
  if (secret.length < MIN_LENGTH[kind] || secret.length > MAX_SECRET_LENGTH) {
    return false;
  }
  return kind === 'password' || /^[0-9]+$/.test(secret);
}

function parseSettings(value: unknown): AppLockSettingsType | undefined {
  if (typeof value !== 'object' || value == null) {
    return undefined;
  }
  const { secretKind, secret, timeoutMinutes, osAuth } = value as Record<
    string,
    unknown
  >;
  const timeout = normalizeTimeout(timeoutMinutes);
  if (
    !isSecretKind(secretKind) ||
    typeof secret !== 'string' ||
    timeout == null ||
    typeof osAuth !== 'boolean'
  ) {
    return undefined;
  }
  return { secretKind, secret, timeoutMinutes: timeout, osAuth };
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
  // The lock window in which the lock was just set up. Until it closes, it
  // may pick the icon without entering the new secret again.
  #freshSetupWindow: BrowserWindow | undefined;
  #busy = false;
  #osAuthInProgress = false;
  // Bumped on every lock, so a slow OS verification can't unlock a later one
  #lockGeneration = 0;

  constructor(options: AppLockOptionsType) {
    this.#options = options;
    this.#configPath = join(options.userDataPath, CONFIG_FILE_NAME);
    this.#config = this.#load();

    ipcMain.handle('app-lock:get-state', event => {
      this.#assertSender(event);
      return this.#getState();
    });
    ipcMain.handle('app-lock:unlock', (event, secret: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#unlock(secret));
    });
    // Not exclusive: the secret must stay usable while the OS dialog is open
    ipcMain.handle('app-lock:os-auth', (event, message: unknown) => {
      this.#assertSender(event);
      return this.#unlockWithOsAuth(message);
    });
    ipcMain.handle('app-lock:setup', (event, settings: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#setup(settings));
    });
    ipcMain.handle(
      'app-lock:change',
      (event, currentSecret: unknown, settings: unknown) => {
        this.#assertSender(event);
        return this.#exclusive(() => this.#change(currentSecret, settings));
      }
    );
    ipcMain.handle(
      'app-lock:set-icon',
      (event, iconId: unknown, currentSecret: unknown) => {
        this.#assertSender(event);
        return this.#exclusive(() => this.#setIcon(iconId, currentSecret));
      }
    );
    ipcMain.handle('app-lock:resize', (event, height: unknown) => {
      this.#assertSender(event);
      this.#resizeLockWindow(height);
    });

    powerMonitor.on('lock-screen', () => this.lock('os-lock-screen'));
    powerMonitor.on('suspend', () => this.lock('os-suspend'));

    setInterval(() => this.#checkIdle(), IDLE_CHECK_INTERVAL_MS).unref();
  }

  isLocked(): boolean {
    return this.#locked;
  }

  getIconId(): AppLockIconIdType {
    return this.#config?.iconId ?? DEFAULT_APP_LOCK_ICON_ID;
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

    // Closing to tray locks the app, so reopening it requires unlocking.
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
    this.#lockGeneration += 1;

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

  #resizeLockWindow(height: unknown): void {
    const window = this.#lockWindow;
    if (
      !window ||
      window.isDestroyed() ||
      typeof height !== 'number' ||
      !Number.isFinite(height)
    ) {
      return;
    }
    const target = Math.min(
      Math.max(Math.ceil(height), MIN_LOCK_WINDOW_HEIGHT),
      MAX_LOCK_WINDOW_HEIGHT
    );
    const [width, current] = window.getContentSize();
    if (width != null && current !== target) {
      window.setContentSize(width, target);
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

  async #getState(): Promise<AppLockStateType> {
    const osAuthAvailable = await this.#isOsAuthAvailable();
    const config = this.#config;
    return {
      mode: config ? 'unlock' : 'setup',
      retryAfterMs: this.#getRetryAfterMs(),
      timeoutMinutes: config?.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES,
      secretKind: config?.secretKind ?? 'pin',
      minLength: MIN_LENGTH,
      osAuthAvailable,
      osAuthEnabled: config?.osAuth ?? false,
      iconId: this.getIconId(),
    };
  }

  // Never rejects, and never keeps the lock window waiting for long.
  async #isOsAuthAvailable(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<boolean>(resolve => {
      timer = setTimeout(() => {
        log.warn('OS verification availability check timed out');
        resolve(false);
      }, OS_AUTH_AVAILABILITY_TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.#options.osAuth.isAvailable(), timeout]);
    } catch (error) {
      log.warn(
        'OS verification availability check failed',
        Errors.toLogFormat(error)
      );
      return false;
    } finally {
      clearTimeout(timer);
    }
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

  // Checks the secret and keeps the failed-attempt bookkeeping up to date.
  async #verify(secret: unknown): Promise<AppLockResultType> {
    const config = this.#config;
    if (!config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }

    const retryAfterMs = this.#getRetryAfterMs();
    if (retryAfterMs > 0) {
      return { ok: false, reason: 'throttled', retryAfterMs };
    }

    if (typeof secret !== 'string' || secret.length > MAX_SECRET_LENGTH) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    const expected = Buffer.from(config.hash, 'base64');
    const actual = await derive(secret, Buffer.from(config.salt, 'base64'));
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
    log.warn(`wrong secret (failed attempts: ${failedAttempts})`);
    return { ok: false, reason: 'wrong-secret', retryAfterMs: delay };
  }

  async #unlock(secret: unknown): Promise<AppLockResultType> {
    const result = await this.#verify(secret);
    if (result.ok) {
      this.#finishUnlock();
    }
    return result;
  }

  async #unlockWithOsAuth(message: unknown): Promise<AppLockResultType> {
    const config = this.#config;
    if (!config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }
    if (!config.osAuth || !(await this.#isOsAuthAvailable())) {
      return { ok: false, reason: 'os-auth-unavailable', retryAfterMs: 0 };
    }
    if (this.#osAuthInProgress) {
      throw new Error('AppLock: OS verification already in progress');
    }

    const generation = this.#lockGeneration;
    let verified = false;
    this.#osAuthInProgress = true;
    try {
      verified = await this.#options.osAuth.verify(
        typeof message === 'string'
          ? message.slice(0, MAX_OS_AUTH_MESSAGE_LENGTH)
          : ''
      );
    } finally {
      this.#osAuthInProgress = false;
    }

    if (!verified) {
      return { ok: false, reason: 'os-auth-failed', retryAfterMs: 0 };
    }
    // The secret may have been used, or OS verification turned off, while
    // the OS dialog was open.
    if (
      this.#locked &&
      generation === this.#lockGeneration &&
      this.#config?.osAuth === true
    ) {
      this.#finishUnlock();
    }
    return { ok: true };
  }

  async #setup(rawSettings: unknown): Promise<AppLockResultType> {
    const settings = parseSettings(rawSettings);
    // Setting up is only possible while nothing is configured
    if (
      this.#config ||
      !settings ||
      !isValidSecret(settings.secretKind, settings.secret)
    ) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }
    if (settings.osAuth && !(await this.#isOsAuthAvailable())) {
      return { ok: false, reason: 'os-auth-unavailable', retryAfterMs: 0 };
    }

    await this.#setSecret(settings);
    log.info(
      `configured (${settings.secretKind}, OS verification: ${settings.osAuth})`
    );
    // The window stays open for the icon to be picked; #setIcon unlocks.
    this.#freshSetupWindow = this.#lockWindow;
    return { ok: true };
  }

  async #setIcon(
    iconId: unknown,
    currentSecret: unknown
  ): Promise<AppLockResultType> {
    if (!this.#config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }
    if (!isAppLockIconId(iconId)) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    const isFreshSetup =
      this.#lockWindow != null && this.#freshSetupWindow === this.#lockWindow;
    if (!isFreshSetup) {
      const result = await this.#verify(currentSecret);
      if (!result.ok) {
        return result;
      }
    }

    // Re-read: #verify may have reset the failed-attempt counters
    const config = this.#config;
    if (config.iconId !== iconId) {
      this.#save({ ...config, iconId });
      log.info(`icon changed to ${iconId}`);
      try {
        this.#options.onIconChanged(iconId);
      } catch (error) {
        log.error('failed to apply icon', Errors.toLogFormat(error));
      }
    }
    this.#finishUnlock();
    return { ok: true };
  }

  async #change(
    currentSecret: unknown,
    rawSettings: unknown
  ): Promise<AppLockResultType> {
    const previous = this.#config;
    if (!previous) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }

    const settings = parseSettings(rawSettings);
    if (!settings) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }
    const keepSecret = settings.secret === '';
    if (
      keepSecret
        ? // Switching kind needs a new secret of that kind
          settings.secretKind !== previous.secretKind
        : !isValidSecret(settings.secretKind, settings.secret)
    ) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }
    // Only checked when turning it on, so it can always be turned off
    if (
      settings.osAuth &&
      !previous.osAuth &&
      !(await this.#isOsAuthAvailable())
    ) {
      return { ok: false, reason: 'os-auth-unavailable', retryAfterMs: 0 };
    }

    const result = await this.#verify(currentSecret);
    if (!result.ok) {
      return result;
    }

    if (keepSecret) {
      // Re-read: #verify may have reset the failed-attempt counters
      const config = this.#config ?? previous;
      this.#save({
        ...config,
        timeoutMinutes: settings.timeoutMinutes,
        osAuth: settings.osAuth,
      });
    } else {
      await this.#setSecret(settings);
    }
    log.info(
      `settings changed (${settings.secretKind}, ` +
        `OS verification: ${settings.osAuth})`
    );
    this.#finishUnlock();
    return { ok: true };
  }

  async #setSecret(settings: AppLockSettingsType): Promise<void> {
    const salt = randomBytes(16);
    const hash = await derive(settings.secret, salt);
    this.#save({
      salt: salt.toString('base64'),
      hash: hash.toString('base64'),
      secretKind: settings.secretKind,
      osAuth: settings.osAuth,
      iconId: this.getIconId(),
      timeoutMinutes: settings.timeoutMinutes,
      failedAttempts: 0,
      retryNotBefore: 0,
    });
  }

  #finishUnlock(): void {
    log.info('unlocked');
    this.#locked = false;
    this.#freshSetupWindow = undefined;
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

    // A present but unreadable file must not silently fall back to "nothing
    // configured", so anything unexpected here is fatal.
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed == null) {
      throw new Error('AppLock: malformed config file');
    }
    const {
      salt,
      hash,
      secretKind,
      osAuth,
      iconId,
      timeoutMinutes,
      failedAttempts,
      retryNotBefore,
    } = parsed as Record<string, unknown>;
    if (typeof salt !== 'string' || typeof hash !== 'string') {
      throw new Error('AppLock: malformed config file');
    }
    return {
      salt,
      hash,
      // Files written before kinds existed only ever held a "PIN"
      secretKind: isSecretKind(secretKind) ? secretKind : 'pin',
      osAuth: osAuth === true,
      iconId: isAppLockIconId(iconId) ? iconId : DEFAULT_APP_LOCK_ICON_ID,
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
