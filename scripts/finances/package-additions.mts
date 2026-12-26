// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// What this fork adds to upstream's package.json. When moving to a new version
// of Signal, package.json is upstream's plus this, instead of a merge: it
// changes in every version and would conflict often.

type PackageJson = {
  devDependencies: Record<string, string>;
  build: { files: Array<unknown>; win: { asarUnpack: Array<string> } };
};

const FILES = ['app_lock.html', 'news_widget.html', 'applock-face-models/*'];
const UNPACKED = 'images/applock-icons/*/app.ico';
const FACE_PACKAGE = '@vladmandic/face-api';
const FACE_VERSION = '1.7.15';

export function addToPackageJson(text: string): string {
  const json = JSON.parse(text) as PackageJson;
  const { files, win } = json.build;

  json.devDependencies = Object.fromEntries(
    Object.entries({
      ...json.devDependencies,
      [FACE_PACKAGE]: FACE_VERSION,
    }).toSorted(([a], [b]) => (a < b ? -1 : 1))
  );
  const position = files.indexOf('about.html');
  if (position === -1) {
    throw new Error('package.json: about.html not found in build.files');
  }
  files.splice(position + 1, 0, ...FILES.filter(f => !files.includes(f)));
  if (!win.asarUnpack.includes(UNPACKED)) {
    win.asarUnpack.push(UNPACKED);
  }
  return `${JSON.stringify(json, null, 2)}\n`;
}
