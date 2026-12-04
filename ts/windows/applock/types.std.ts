// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import type { AppLockIconIdType } from './icons.std.ts';

// 'pin' is digits only; 'password' is free text with a longer minimum.
export type AppLockSecretKindType = 'pin' | 'password';

export type AppLockStateType = Readonly<{
  mode: 'setup' | 'unlock';
  retryAfterMs: number;
  timeoutMinutes: number;
  secretKind: AppLockSecretKindType;
  minLength: Readonly<Record<AppLockSecretKindType, number>>;
  // Whether the OS can verify the user right now (Windows Hello)
  osAuthAvailable: boolean;
  osAuthEnabled: boolean;
  iconId: AppLockIconIdType;
}>;

export type AppLockResultType = Readonly<
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'wrong-secret'
        | 'throttled'
        | 'invalid'
        | 'not-configured'
        | 'os-auth-failed'
        | 'os-auth-unavailable';
      retryAfterMs: number;
    }
>;

export type AppLockSettingsType = Readonly<{
  secretKind: AppLockSecretKindType;
  // When changing settings, an empty string keeps the current secret
  secret: string;
  timeoutMinutes: number;
  osAuth: boolean;
}>;

export type AppLockApiType = Readonly<{
  getState: () => Promise<AppLockStateType>;
  unlock: (secret: string) => Promise<AppLockResultType>;
  // `message` is shown by the OS in its verification dialog
  unlockWithOsAuth: (message: string) => Promise<AppLockResultType>;
  setup: (settings: AppLockSettingsType) => Promise<AppLockResultType>;
  change: (
    currentSecret: string,
    settings: AppLockSettingsType
  ) => Promise<AppLockResultType>;
  // Picks the icon set and unlocks. `currentSecret` is not checked right
  // after `setup` succeeded in the same window.
  setIcon: (
    iconId: AppLockIconIdType,
    currentSecret: string
  ) => Promise<AppLockResultType>;
  // Asks for the window to be made as tall as the page content
  resize: (height: number) => Promise<void>;
}>;
