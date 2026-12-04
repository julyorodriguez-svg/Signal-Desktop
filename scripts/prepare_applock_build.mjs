// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only
// @ts-check
import fs from 'node:fs';
import _ from 'lodash';
import packageJson from '../package.json' with { type: 'json' };
import productionConfig from '../config/production.json' with { type: 'json' };

// Prepares a personal, unofficial build of this fork (see app/AppLock.main.ts):
//   - gives it its own name, app id and icon, so it installs side by side
//     with the official app, keeps its own data directory, and doesn't use
//     Signal's name or logo
//   - removes Signal's code signing certificate (we don't have it)
//   - turns off auto-updates, which would replace the fork with the official app
//
// Like the other prepare_*_build scripts, this rewrites files in place and is
// meant to run on a throwaway checkout (CI), not to be committed.

const NAME_PATH = 'name';
const PRODUCTION_NAME = 'signal-desktop';
const APPLOCK_NAME = 'finances-desktop';

const PRODUCT_NAME_PATH = 'productName';
const PRODUCTION_PRODUCT_NAME = 'Signal';
const APPLOCK_PRODUCT_NAME = 'Finances';

const APP_ID_PATH = 'build.appId';
const PRODUCTION_APP_ID = 'org.whispersystems.signal-desktop';
const APPLOCK_APP_ID = 'local.finances.desktop';

const STARTUP_WM_CLASS_PATH = 'build.linux.desktop.entry.StartupWMClass';
const PRODUCTION_WM_CLASS = 'signal';
const APPLOCK_WM_CLASS = 'finances';

const DESKTOP_NAME_PATH = 'desktopName';
const PRODUCTION_DESKTOP_NAME = 'signal.desktop';
const APPLOCK_DESKTOP_NAME = 'finances.desktop';

const EXECUTABLE_NAME_PATH = 'build.linux.executableName';
const PRODUCTION_EXECUTABLE_NAME = 'signal-desktop';
const APPLOCK_EXECUTABLE_NAME = 'finances-desktop';

const AUTHOR_NAME_PATH = 'author.name';
const PRODUCTION_AUTHOR_NAME = 'Signal Messenger, LLC';
const APPLOCK_AUTHOR_NAME = 'Unofficial personal build';

// The executable, the installer and new shortcuts get the default icon of the
// app lock's icon picker; see ts/windows/applock/icons.std.ts
const DEFAULT_ICON_PATH = './images/applock-icons/bars/app.ico';
const WIN_ICON_PATH = './build/icons/win/icon.ico';

const WIN_SIGNING_PATHS = [
  'build.win.signtoolOptions.certificateSubjectName',
  'build.win.signtoolOptions.certificateSha1',
  'build.win.signtoolOptions.publisherName',
];

// -------

/**
 * @param {object} object
 * @param {string} objectPath
 * @param {unknown} expected
 */
function checkValue(object, objectPath, expected) {
  const actual = _.get(object, objectPath);
  if (actual !== expected) {
    throw new Error(
      `${objectPath} was ${String(actual)}; expected ${String(expected)}`
    );
  }
}

// ------

checkValue(packageJson, NAME_PATH, PRODUCTION_NAME);
checkValue(packageJson, PRODUCT_NAME_PATH, PRODUCTION_PRODUCT_NAME);
checkValue(packageJson, APP_ID_PATH, PRODUCTION_APP_ID);
checkValue(packageJson, STARTUP_WM_CLASS_PATH, PRODUCTION_WM_CLASS);
checkValue(packageJson, DESKTOP_NAME_PATH, PRODUCTION_DESKTOP_NAME);
checkValue(packageJson, EXECUTABLE_NAME_PATH, PRODUCTION_EXECUTABLE_NAME);
checkValue(packageJson, AUTHOR_NAME_PATH, PRODUCTION_AUTHOR_NAME);
checkValue(productionConfig, 'updatesEnabled', true);

// -------

_.set(packageJson, NAME_PATH, APPLOCK_NAME);
_.set(packageJson, PRODUCT_NAME_PATH, APPLOCK_PRODUCT_NAME);
_.set(packageJson, APP_ID_PATH, APPLOCK_APP_ID);
_.set(packageJson, STARTUP_WM_CLASS_PATH, APPLOCK_WM_CLASS);
_.set(packageJson, DESKTOP_NAME_PATH, APPLOCK_DESKTOP_NAME);
_.set(packageJson, EXECUTABLE_NAME_PATH, APPLOCK_EXECUTABLE_NAME);
_.set(packageJson, AUTHOR_NAME_PATH, APPLOCK_AUTHOR_NAME);
for (const path of WIN_SIGNING_PATHS) {
  _.unset(packageJson, path);
}

_.set(productionConfig, 'updatesEnabled', false);

// -------

console.log('prepare_applock_build: updating package.json');
fs.writeFileSync('./package.json', JSON.stringify(packageJson, null, '  '));

console.log('prepare_applock_build: replacing the Windows icon');
fs.copyFileSync(DEFAULT_ICON_PATH, WIN_ICON_PATH);

console.log('prepare_applock_build: updating config/production.json');
fs.writeFileSync(
  './config/production.json',
  `${JSON.stringify(productionConfig, null, '  ')}\n`
);
