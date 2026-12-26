// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// App lock (fork-only feature).
//
// Keeps the main window hidden until the user proves who they are in a small,
// separate lock window: with a secret (a numeric PIN or a password) and,
// optionally, with their face in front of the camera. The app locks on
// startup, when the main window is hidden (closed to tray), when the OS
// session locks or suspends, after a period without using the app, and on
// demand.
//
// The lock window is also where the user picks which icon set the app wears
// (window, taskbar and tray).
//
// Face unlock: the lock window runs the recognition models on the camera
// image and sends face descriptors here, where they are compared with the
// ones saved when the face was registered. Nothing leaves the computer. It
// is a convenience, weaker than the secret: there is no liveness check, so a
// good photo of the user can pass.
//
// Note: this is an access gate for the UI, not encryption. The message
// database on disk is protected exactly as in upstream Signal Desktop.

import {
  BrowserWindow as ElectronBrowserWindow,
  ipcMain,
  powerMonitor,
  screen,
} from 'electron';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { createLogger } from '../ts/logging/log.std.ts';
import * as Errors from '../ts/types/errors.std.ts';
import {
  DEFAULT_APP_LOCK_ICON_ID,
  isAppLockIconId,
} from '../ts/windows/applock/icons.std.ts';
import type { AppLockIconIdType } from '../ts/windows/applock/icons.std.ts';
import {
  APP_LOCK_FACE_DESCRIPTOR_LENGTH,
  APP_LOCK_FACE_ENABLED,
  APP_LOCK_FACE_MAX_SAMPLES,
  APP_LOCK_FACE_MIN_SAMPLES,
  APP_LOCK_FACE_NETS,
} from '../ts/windows/applock/types.std.ts';
import type {
  AppLockFaceModelType,
  AppLockFaceNetType,
  AppLockResultType,
  AppLockSecretKindType,
  AppLockSettingsType,
  AppLockStateType,
} from '../ts/windows/applock/types.std.ts';
import { parseNewsSettings } from '../ts/windows/news/types.std.ts';
import type { NewsSettingsType } from '../ts/windows/news/types.std.ts';

const log = createLogger('AppLock');

const CONFIG_FILE_NAME = 'app-lock.json';
const MIN_LENGTH: Readonly<Record<AppLockSecretKindType, number>> = {
  pin: 4,
  password: 8,
};
const MAX_SECRET_LENGTH = 128;

// Two descriptors of the same face are usually less than 0.45 apart, and
// those of different people more than 0.6.
const FACE_MATCH_DISTANCE = 0.48;
// Matching descriptors needed in a row to unlock
const FACE_MATCHES_NEEDED = 2;
// Descriptors of other faces accepted before only the secret unlocks
const MAX_FACE_FAILURES = 12;
// The settings show two columns; see .columns in app_lock.html
const LOCK_WINDOW_WIDTH = 400;
const WIDE_LOCK_WINDOW_WIDTH = 784;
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
  // Descriptors of the registered face; empty when face unlock is off
  faceDescriptors: ReadonlyArray<ReadonlyArray<number>>;
  // Reset when the secret is entered correctly
  faceFailures: number;
  iconId: AppLockIconIdType;
  // 0 disables the inactivity lock
  timeoutMinutes: number;
  failedAttempts: number;
  retryNotBefore: number;
};

export type AppLockOptionsType = Readonly<{
  userDataPath: string;
  // Folder with the face recognition models; see
  // scripts/copy-applock-face-models.mjs
  faceModelDir: string;
  // Creates the lock window without loading its page
  createLockWindow: () => Promise<BrowserWindow>;
  loadLockWindow: (window: BrowserWindow) => Promise<void>;
  // When true (for example during a call) the inactivity lock is postponed
  shouldPostponeIdleLock: () => boolean;
  // With a tray icon, locking just leaves the app in the tray: the lock
  // window only shows when the user comes back to the app
  hasTrayIcon: () => Promise<boolean>;
  // Called when the lock window is dismissed without unlocking
  onLockWindowDismissed: () => void;
  // Called when the user picks a different icon set
  onIconChanged: (iconId: AppLockIconIdType) => void;
  // The settings of the news widget are changed in the lock window too
  getNewsSettings: () => NewsSettingsType;
  onNewsSettingsChanged: (settings: NewsSettingsType) => void;
  // Reading the news does not count as using the app
  isNewsWindow: (window: BrowserWindow) => boolean;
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
  const { secretKind, secret, timeoutMinutes } = value as Record<
    string,
    unknown
  >;
  const timeout = normalizeTimeout(timeoutMinutes);
  if (
    !isSecretKind(secretKind) ||
    typeof secret !== 'string' ||
    timeout == null
  ) {
    return undefined;
  }
  return { secretKind, secret, timeoutMinutes: timeout };
}

function parseFaceDescriptor(value: unknown): Array<number> | undefined {
  if (
    !Array.isArray(value) ||
    value.length !== APP_LOCK_FACE_DESCRIPTOR_LENGTH ||
    !value.every(item => typeof item === 'number' && Number.isFinite(item))
  ) {
    return undefined;
  }
  return value;
}

function parseFaceDescriptors(
  value: unknown,
  { min, max }: { min: number; max: number }
): Array<Array<number>> | undefined {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    return undefined;
  }
  const result = new Array<Array<number>>();
  for (const item of value) {
    const descriptor = parseFaceDescriptor(item);
    if (!descriptor) {
      return undefined;
    }
    result.push(descriptor);
  }
  return result;
}

function faceDistance(
  a: ReadonlyArray<number>,
  b: ReadonlyArray<number>
): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    sum += difference * difference;
  }
  return Math.sqrt(sum);
}

function isFaceNet(value: unknown): value is AppLockFaceNetType {
  return APP_LOCK_FACE_NETS.some(net => net === value);
}

function getFaceManifestPath(dir: string, net: AppLockFaceNetType): string {
  return join(dir, `${net}_model-weights_manifest.json`);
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
  // The lock window in which the secret was entered to open the settings
  #settingsWindow: BrowserWindow | undefined;
  // When the app was last seen in use; see #checkIdle
  #lastActiveAt = Date.now();
  #busy = false;
  readonly #faceAvailable: boolean;
  #faceMatchStreak = 0;

  constructor(options: AppLockOptionsType) {
    this.#options = options;
    this.#configPath = join(options.userDataPath, CONFIG_FILE_NAME);
    this.#config = this.#load();
    this.#faceAvailable =
      APP_LOCK_FACE_ENABLED &&
      APP_LOCK_FACE_NETS.every(net =>
        existsSync(getFaceManifestPath(options.faceModelDir, net))
      );
    if (APP_LOCK_FACE_ENABLED && !this.#faceAvailable) {
      log.warn('face recognition models not found; face unlock is off');
    }

    ipcMain.handle('app-lock:get-state', event => {
      this.#assertSender(event);
      return this.#getState();
    });
    ipcMain.handle('app-lock:unlock', (event, secret: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#unlock(secret));
    });
    ipcMain.handle('app-lock:face-unlock', (event, descriptor: unknown) => {
      this.#assertSender(event);
      return this.#unlockWithFace(descriptor);
    });
    ipcMain.handle('app-lock:get-face-model', (event, net: unknown) => {
      this.#assertSender(event);
      return this.#readFaceModel(net);
    });
    ipcMain.handle('app-lock:set-face', (event, descriptors: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#setFace(descriptors));
    });
    ipcMain.handle('app-lock:open-settings', (event, secret: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#openSettings(secret));
    });
    ipcMain.handle('app-lock:close-settings', event => {
      this.#assertSender(event);
      this.#settingsWindow = undefined;
    });
    ipcMain.handle('app-lock:setup', (event, settings: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#setup(settings));
    });
    ipcMain.handle('app-lock:change', (event, settings: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#change(settings));
    });
    ipcMain.handle('app-lock:set-icon', (event, iconId: unknown) => {
      this.#assertSender(event);
      return this.#exclusive(() => this.#setIcon(iconId));
    });
    ipcMain.handle(
      'app-lock:resize',
      (event, height: unknown, wide: unknown) => {
        this.#assertSender(event);
        this.#resizeLockWindow(height, wide === true);
      }
    );

    powerMonitor.on('lock-screen', () => this.lock('os-lock-screen'));
    powerMonitor.on('suspend', () => this.lock('os-suspend'));

    setInterval(() => this.#checkIdle(), IDLE_CHECK_INTERVAL_MS).unref();
  }

  isLocked(): boolean {
    return this.#locked;
  }

  // The user is about to unlock the app or changing its settings
  isWindowVisible(): boolean {
    const window = this.#lockWindow;
    return window != null && !window.isDestroyed() && window.isVisible();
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
    this.#faceMatchStreak = 0;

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
      void this.#showLockWindowUnlessInTray();
    }
  }

  async #showLockWindowUnlessInTray(): Promise<void> {
    let hasTrayIcon = false;
    try {
      hasTrayIcon = await this.#options.hasTrayIcon();
    } catch (error) {
      log.warn('failed to check for the tray icon', Errors.toLogFormat(error));
    }
    if (!this.#locked || this.#lockWindow || this.#lockWindowPromise) {
      return;
    }
    if (hasTrayIcon) {
      // Opening the app from the tray will ask to unlock
      this.#showMainOnUnlock = false;
      return;
    }
    // Without a tray icon the lock window is the only way back
    this.#showLockWindow({ inactive: true });
  }

  // The app counts as in use while one of its windows has the focus and the
  // user is at the keyboard or mouse. Working in other programs does not
  // keep it unlocked.
  #checkIdle(): void {
    if (this.#locked) {
      return;
    }
    const now = Date.now();
    const focusedWindow = ElectronBrowserWindow.getFocusedWindow();
    const isInUse =
      focusedWindow != null &&
      !this.#options.isNewsWindow(focusedWindow) &&
      powerMonitor.getSystemIdleTime() * 1000 < 2 * IDLE_CHECK_INTERVAL_MS;
    if (isInUse || this.#options.shouldPostponeIdleLock()) {
      this.#lastActiveAt = now;
      return;
    }

    const config = this.#config;
    if (!config || config.timeoutMinutes <= 0) {
      return;
    }
    // A clock set backwards must not postpone the lock
    if (this.#lastActiveAt > now) {
      this.#lastActiveAt = now;
    }
    if (now - this.#lastActiveAt >= config.timeoutMinutes * 60 * 1000) {
      this.lock('inactivity');
    }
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

  #resizeLockWindow(height: unknown, wide: boolean): void {
    const window = this.#lockWindow;
    if (
      !window ||
      window.isDestroyed() ||
      typeof height !== 'number' ||
      !Number.isFinite(height)
    ) {
      return;
    }
    const targetHeight = Math.min(
      Math.max(Math.ceil(height), MIN_LOCK_WINDOW_HEIGHT),
      MAX_LOCK_WINDOW_HEIGHT
    );
    const targetWidth = wide ? WIDE_LOCK_WINDOW_WIDTH : LOCK_WINDOW_WIDTH;
    const [currentWidth, currentHeight] = window.getContentSize();
    if (currentWidth === targetWidth && currentHeight === targetHeight) {
      return;
    }

    const before = window.getBounds();
    window.setContentSize(targetWidth, targetHeight);
    if (currentWidth !== targetWidth) {
      // Grows and shrinks around its center, without leaving the screen
      const after = window.getBounds();
      const { workArea } = screen.getDisplayMatching(before);
      const clamp = (value: number, min: number, max: number) =>
        Math.max(min, Math.min(value, max));
      window.setPosition(
        clamp(
          Math.round(before.x + (before.width - after.width) / 2),
          workArea.x,
          workArea.x + workArea.width - after.width
        ),
        clamp(before.y, workArea.y, workArea.y + workArea.height - after.height)
      );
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
    const config = this.#config;
    return {
      mode: config ? 'unlock' : 'setup',
      retryAfterMs: this.#getRetryAfterMs(),
      timeoutMinutes: config?.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES,
      secretKind: config?.secretKind ?? 'pin',
      minLength: MIN_LENGTH,
      faceAvailable: this.#faceAvailable,
      faceEnrolled: this.#isFaceEnrolled(),
      faceLocked: (config?.faceFailures ?? 0) >= MAX_FACE_FAILURES,
      iconId: this.getIconId(),
      news: this.#options.getNewsSettings(),
    };
  }

  #isFaceEnrolled(): boolean {
    return (
      APP_LOCK_FACE_ENABLED && (this.#config?.faceDescriptors.length ?? 0) > 0
    );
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
      if (
        config.failedAttempts !== 0 ||
        config.retryNotBefore !== 0 ||
        config.faceFailures !== 0
      ) {
        this.#save({
          ...config,
          failedAttempts: 0,
          retryNotBefore: 0,
          faceFailures: 0,
        });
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

  // Compares a descriptor computed by the lock window from the camera image
  // with the registered ones.
  async #unlockWithFace(rawDescriptor: unknown): Promise<AppLockResultType> {
    const config = this.#config;
    if (!config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }
    if (!this.#locked || !this.#faceAvailable || !this.#isFaceEnrolled()) {
      return { ok: false, reason: 'face-unavailable', retryAfterMs: 0 };
    }
    if (config.faceFailures >= MAX_FACE_FAILURES) {
      return { ok: false, reason: 'face-locked', retryAfterMs: 0 };
    }
    const descriptor = parseFaceDescriptor(rawDescriptor);
    if (!descriptor) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    const distance = Math.min(
      ...config.faceDescriptors.map(known => faceDistance(known, descriptor))
    );
    if (distance >= FACE_MATCH_DISTANCE) {
      this.#faceMatchStreak = 0;
      const faceFailures = config.faceFailures + 1;
      this.#save({ ...config, faceFailures });
      log.warn(
        `face not recognized (distance ${distance.toFixed(2)}, ` +
          `failures: ${faceFailures})`
      );
      return {
        ok: false,
        reason:
          faceFailures >= MAX_FACE_FAILURES ? 'face-locked' : 'face-no-match',
        retryAfterMs: 0,
      };
    }

    this.#faceMatchStreak += 1;
    if (this.#faceMatchStreak < FACE_MATCHES_NEEDED) {
      return { ok: false, reason: 'face-again', retryAfterMs: 0 };
    }
    log.info(`face recognized (distance ${distance.toFixed(2)})`);
    if (config.faceFailures !== 0) {
      this.#save({ ...config, faceFailures: 0 });
    }
    this.#finishUnlock();
    return { ok: true };
  }

  async #readFaceModel(net: unknown): Promise<AppLockFaceModelType> {
    if (!isFaceNet(net)) {
      throw new Error('AppLock: unknown face model');
    }
    const dir = this.#options.faceModelDir;
    const manifest: unknown = JSON.parse(
      await readFile(getFaceManifestPath(dir, net), 'utf8')
    );
    if (!Array.isArray(manifest)) {
      throw new Error('AppLock: malformed face model manifest');
    }

    const specs = new Array<unknown>();
    const chunks = new Array<Buffer<ArrayBuffer>>();
    for (const group of manifest as ReadonlyArray<Record<string, unknown>>) {
      const { weights, paths } = group;
      if (!Array.isArray(weights) || !Array.isArray(paths)) {
        throw new Error('AppLock: malformed face model manifest');
      }
      specs.push(...weights);
      for (const path of paths) {
        // oxlint-disable-next-line no-await-in-loop
        chunks.push(await readFile(join(dir, basename(String(path)))));
      }
    }
    return { specs, data: new Uint8Array(Buffer.concat(chunks)) };
  }

  // Lets the lock window change the settings once the secret is entered
  async #openSettings(secret: unknown): Promise<AppLockResultType> {
    const result = await this.#verify(secret);
    if (result.ok) {
      this.#settingsWindow = this.#lockWindow;
    }
    return result;
  }

  #isSettingsOpen(): boolean {
    return (
      this.#lockWindow != null && this.#settingsWindow === this.#lockWindow
    );
  }

  // Registers the face (or, with `null`, removes it). From the settings it
  // unlocks; right after setting up it does not, because the icon is still
  // to be picked in the same window.
  async #setFace(rawDescriptors: unknown): Promise<AppLockResultType> {
    if (!this.#config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }
    const faceDescriptors =
      rawDescriptors == null
        ? []
        : parseFaceDescriptors(rawDescriptors, {
            min: APP_LOCK_FACE_MIN_SAMPLES,
            max: APP_LOCK_FACE_MAX_SAMPLES,
          });
    if (!faceDescriptors) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }
    if (
      !APP_LOCK_FACE_ENABLED ||
      (faceDescriptors.length > 0 && !this.#faceAvailable)
    ) {
      return { ok: false, reason: 'face-unavailable', retryAfterMs: 0 };
    }

    const isFreshSetup = this.#isFreshSetup();
    if (!isFreshSetup && !this.#isSettingsOpen()) {
      return { ok: false, reason: 'not-authorized', retryAfterMs: 0 };
    }

    this.#save({ ...this.#config, faceDescriptors, faceFailures: 0 });
    log.info(
      faceDescriptors.length > 0
        ? `face registered (${faceDescriptors.length} samples)`
        : 'face removed'
    );
    if (!isFreshSetup) {
      this.#finishUnlock();
    }
    return { ok: true };
  }

  #isFreshSetup(): boolean {
    return (
      this.#lockWindow != null && this.#freshSetupWindow === this.#lockWindow
    );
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

    await this.#setSecret(settings);
    log.info(`configured (${settings.secretKind})`);
    // The window stays open for the face to be registered and the icon to be
    // picked; #setIcon unlocks.
    this.#freshSetupWindow = this.#lockWindow;
    return { ok: true };
  }

  async #setIcon(iconId: unknown): Promise<AppLockResultType> {
    const config = this.#config;
    if (!config) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }
    if (!isAppLockIconId(iconId)) {
      return { ok: false, reason: 'invalid', retryAfterMs: 0 };
    }

    if (!this.#isFreshSetup() && !this.#isSettingsOpen()) {
      return { ok: false, reason: 'not-authorized', retryAfterMs: 0 };
    }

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

  async #change(rawSettings: unknown): Promise<AppLockResultType> {
    const previous = this.#config;
    if (!previous) {
      return { ok: false, reason: 'not-configured', retryAfterMs: 0 };
    }

    const settings = parseSettings(rawSettings);
    const news = parseNewsSettings(
      (rawSettings as { news?: unknown } | undefined)?.news
    );
    if (!settings || !news) {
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

    if (!this.#isSettingsOpen()) {
      return { ok: false, reason: 'not-authorized', retryAfterMs: 0 };
    }

    if (keepSecret) {
      this.#save({
        ...previous,
        timeoutMinutes: settings.timeoutMinutes,
      });
    } else {
      await this.#setSecret(settings);
    }
    log.info(`settings changed (${settings.secretKind})`);
    try {
      this.#options.onNewsSettingsChanged(news);
    } catch (error) {
      log.error('failed to save news settings', Errors.toLogFormat(error));
    }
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
      faceDescriptors: this.#config?.faceDescriptors ?? [],
      faceFailures: 0,
      iconId: this.getIconId(),
      timeoutMinutes: settings.timeoutMinutes,
      failedAttempts: 0,
      retryNotBefore: 0,
    });
  }

  #finishUnlock(): void {
    log.info('unlocked');
    this.#locked = false;
    this.#lastActiveAt = Date.now();
    this.#freshSetupWindow = undefined;
    this.#settingsWindow = undefined;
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
      faceDescriptors,
      faceFailures,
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
      // A damaged list only turns face unlock off
      faceDescriptors:
        parseFaceDescriptors(faceDescriptors, {
          min: APP_LOCK_FACE_MIN_SAMPLES,
          max: APP_LOCK_FACE_MAX_SAMPLES,
        }) ?? [],
      faceFailures:
        typeof faceFailures === 'number' && faceFailures > 0
          ? Math.floor(faceFailures)
          : 0,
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
    writeFileSync(this.#configPath, `${JSON.stringify(config)}\n`, {
      mode: 0o600,
    });
    this.#config = config;
  }
}
