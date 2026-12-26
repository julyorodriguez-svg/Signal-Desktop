// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Starts the packaged app before it is published, with an empty profile, and
// checks that it asks for a PIN before showing anything and then loads. Meant
// for CI: the app uses its normal data directory and registers its protocols.

import assert from 'node:assert/strict';
import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { _electron as electron, type Page } from 'playwright';
import packageJson from '../../package.json' with { type: 'json' };

if (!process.env.CI) {
  throw new Error('This would use the real profile; run it only in CI');
}

const TIMEOUT = 60_000;
const PIN = '135790';

// Shown in the summary of the run, without having to open its log
process.on('uncaughtExceptionMonitor', error => {
  console.log(`::error::${error.message.replaceAll('\n', '%0A')}`);
});

// Absolute: Windows would look for a relative executable inside of `cwd`
const directory = resolve('release', 'win-unpacked');

// Playwright needs --inspect, which is disabled in the app because it would
// allow anyone to skip the lock. It is only enabled in this copy, which is not
// published: the installer is already built.
const executablePath = resolve(directory, 'smoke-test.exe');
copyFileSync(
  resolve(directory, `${packageJson.productName}.exe`),
  executablePath
);
await flipFuses(executablePath, {
  version: FuseVersion.V1,
  [FuseV1Options.EnableNodeCliInspectArguments]: true,
});

const app = await electron.launch({
  executablePath,
  cwd: directory,
  locale: 'en',
  timeout: TIMEOUT,
});

async function getPage(name: string): Promise<Page> {
  const end = Date.now() + TIMEOUT;
  while (Date.now() < end) {
    const page = app.windows().find(window => window.url().includes(name));
    if (page) {
      return page;
    }
    // oxlint-disable-next-line no-await-in-loop
    await sleep(200);
  }
  throw new Error(`Window not found: ${name}`);
}

function isMainWindowVisible(): Promise<boolean> {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().some(
      window =>
        window.webContents.getURL().includes('background.html') &&
        window.isVisible()
    )
  );
}

try {
  assert.equal(
    await app.evaluate(({ app: main }) => main.getVersion()),
    packageJson.version
  );

  const lock = await getPage('app_lock.html');
  await lock.waitForSelector('#new', { timeout: TIMEOUT });
  assert.equal(await isMainWindowVisible(), false, 'Shown before the PIN');
  console.log('The app starts locked');

  await lock.fill('#new', PIN);
  await lock.fill('#confirm', PIN);
  await lock.click('#submit');
  await lock.waitForSelector('#icon-grid:not([hidden])', { timeout: TIMEOUT });
  // The window closes with this click
  await lock.click('#submit').catch(() => undefined);

  const main = await getPage('background.html');
  await main.waitForSelector('.App', { timeout: TIMEOUT });
  const end = Date.now() + TIMEOUT;
  // oxlint-disable-next-line no-await-in-loop
  while (!(await isMainWindowVisible())) {
    assert.ok(Date.now() < end, 'The main window is not shown after the PIN');
    // oxlint-disable-next-line no-await-in-loop
    await sleep(200);
  }
  console.log('The app opens after setting a PIN');
} finally {
  await app.evaluate(({ app: main }) => main.exit(0)).catch(() => undefined);
}
