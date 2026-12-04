// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

export type AppLockStateType = Readonly<{
  mode: 'setup' | 'unlock';
  retryAfterMs: number;
  timeoutMinutes: number;
  minPinLength: number;
}>;

export type AppLockResultType = Readonly<
  | { ok: true }
  | {
      ok: false;
      reason: 'wrong-pin' | 'throttled' | 'invalid' | 'not-configured';
      retryAfterMs: number;
    }
>;

export type AppLockApiType = Readonly<{
  getState: () => Promise<AppLockStateType>;
  unlock: (pin: string) => Promise<AppLockResultType>;
  setup: (pin: string, timeoutMinutes: number) => Promise<AppLockResultType>;
  change: (
    currentPin: string,
    newPin: string,
    timeoutMinutes: number
  ) => Promise<AppLockResultType>;
}>;
