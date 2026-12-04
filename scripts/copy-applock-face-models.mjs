// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Fork-only: copies the models that the app lock's face unlock runs (see
// app/AppLock.main.ts) out of the @vladmandic/face-api package, so that they
// can be shipped with the app. Without them face unlock is simply not
// offered.

import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

// Keep in sync with APP_LOCK_FACE_NETS in ts/windows/applock/types.std.ts
const NETS = ['tiny_face_detector', 'face_landmark_68', 'face_recognition'];

const sourceDir = join(
  dirname(require.resolve('@vladmandic/face-api/package.json')),
  'model'
);
const targetDir = join(import.meta.dirname, '..', 'applock-face-models');

mkdirSync(targetDir, { recursive: true });

// The models and the library are MIT licensed; the notice ships with them
copyFileSync(join(sourceDir, '..', 'LICENSE'), join(targetDir, 'LICENSE'));

for (const net of NETS) {
  const manifestName = `${net}_model-weights_manifest.json`;
  const manifest = JSON.parse(
    readFileSync(join(sourceDir, manifestName), 'utf8')
  );
  const files = [
    manifestName,
    ...manifest.flatMap(group => group.paths.map(path => basename(path))),
  ];
  for (const file of files) {
    copyFileSync(join(sourceDir, file), join(targetDir, file));
    console.log(`copy-applock-face-models: ${file}`);
  }
}
