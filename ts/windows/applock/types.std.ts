// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import type { AppLockIconIdType } from './icons.std.ts';

// 'pin' is digits only; 'password' is free text with a longer minimum.
export type AppLockSecretKindType = 'pin' | 'password';

// The recognition models the lock window runs on the camera image
export const APP_LOCK_FACE_NETS = [
  'tiny_face_detector',
  'face_landmark_68',
  'face_recognition',
] as const;
export type AppLockFaceNetType = (typeof APP_LOCK_FACE_NETS)[number];

export const APP_LOCK_FACE_DESCRIPTOR_LENGTH = 128;
// How many descriptors of the face are saved when registering it
export const APP_LOCK_FACE_MIN_SAMPLES = 3;
export const APP_LOCK_FACE_MAX_SAMPLES = 8;

export type AppLockFaceModelType = Readonly<{
  // Weight specs from the model's manifest
  specs: ReadonlyArray<unknown>;
  data: Uint8Array<ArrayBuffer>;
}>;

export type AppLockStateType = Readonly<{
  mode: 'setup' | 'unlock';
  retryAfterMs: number;
  timeoutMinutes: number;
  secretKind: AppLockSecretKindType;
  minLength: Readonly<Record<AppLockSecretKindType, number>>;
  // Whether the recognition models were shipped with this build
  faceAvailable: boolean;
  faceEnrolled: boolean;
  // Too many unknown faces: only the secret unlocks until it is entered
  faceLocked: boolean;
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
        // The face matched, but another matching descriptor is needed
        | 'face-again'
        | 'face-no-match'
        | 'face-locked'
        | 'face-unavailable';
      retryAfterMs: number;
    }
>;

export type AppLockSettingsType = Readonly<{
  secretKind: AppLockSecretKindType;
  // When changing settings, an empty string keeps the current secret
  secret: string;
  timeoutMinutes: number;
}>;

export type AppLockApiType = Readonly<{
  getState: () => Promise<AppLockStateType>;
  unlock: (secret: string) => Promise<AppLockResultType>;
  // `descriptor` is computed from the camera image
  unlockWithFace: (
    descriptor: ReadonlyArray<number>
  ) => Promise<AppLockResultType>;
  getFaceModel: (net: AppLockFaceNetType) => Promise<AppLockFaceModelType>;
  // Registers the face, or removes it with `null`. `currentSecret` is not
  // checked right after `setup` succeeded in the same window; otherwise
  // this also unlocks.
  setFace: (
    descriptors: ReadonlyArray<ReadonlyArray<number>> | null,
    currentSecret: string
  ) => Promise<AppLockResultType>;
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
