// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// OS user verification for the app lock (fork-only feature).
//
// On Windows this is Windows Hello through UserConsentVerifier: face,
// fingerprint, or the Windows Hello PIN, whichever the user has set up. The
// API does not let us restrict it to biometrics only.
//
// Other platforms are reported as unavailable.

import { checkAvailability, requestVerification } from '@signalapp/windows-ucv';

import { createLogger } from '../ts/logging/log.std.ts';
import * as Errors from '../ts/types/errors.std.ts';
import type { AppLockOsAuthType } from './AppLock.main.ts';

const log = createLogger('AppLockOsAuth');

export const appLockOsAuth: AppLockOsAuthType = {
  async isAvailable(): Promise<boolean> {
    try {
      const availability = await checkAvailability();
      if (availability !== 'available') {
        log.info(`not available: ${availability}`);
      }
      return availability === 'available';
    } catch (error) {
      // The library throws on anything but Windows
      log.info('availability check failed', Errors.toLogFormat(error));
      return false;
    }
  },

  async verify(message: string): Promise<boolean> {
    try {
      const result = await requestVerification(message);
      log.info(`verification result: ${result}`);
      return result === 'verified';
    } catch (error) {
      // Includes the user dismissing the dialog
      log.info('verification did not complete', Errors.toLogFormat(error));
      return false;
    }
  },
};
