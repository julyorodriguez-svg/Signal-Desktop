// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// The icon sets the user can pick for the window, taskbar and tray. Each id is
// a directory in images/applock-icons, rendered by
// scripts/generate-applock-icons.mjs; keep the two lists in sync.
export const APP_LOCK_ICON_IDS = [
  'bars',
  'trend',
  'donut',
  'coin',
  'wallet',
  'calculator',
  'bank',
  'card',
  'sheet',
  'safe',
  'receipt',
  'briefcase',
] as const;

export type AppLockIconIdType = (typeof APP_LOCK_ICON_IDS)[number];

// Also the icon of the executable and the installer; see
// scripts/finances/prepare-build.mts
export const DEFAULT_APP_LOCK_ICON_ID: AppLockIconIdType = 'bars';

export function isAppLockIconId(value: unknown): value is AppLockIconIdType {
  return APP_LOCK_ICON_IDS.some(id => id === value);
}
