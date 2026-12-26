// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Decides, in .github/workflows/applock-build.yml, whether there is something
// to publish and with which versions. Writes to GITHUB_OUTPUT:
//   signal   version of Signal to build on
//   version  version of the release
//   build    'true' if that combination is not published yet, or if FORCE is set

import { appendFileSync, readFileSync } from 'node:fs';
import { getNextVersion, isNewer, parseSignalVersion } from './version.mts';

type Release = { tag_name: string; body: string | null; draft: boolean };

const { GH_TOKEN, GITHUB_REPOSITORY, FORK, GITHUB_OUTPUT, FORCE } = process.env;
if (!GH_TOKEN || !GITHUB_REPOSITORY || !FORK || !GITHUB_OUTPUT) {
  throw new Error('This only runs in GitHub Actions');
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`https://api.github.com/repos/${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GH_TOKEN}`,
    },
  });
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

const { version: base } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string;
};
// Never a beta: they are marked as prereleases and this endpoint skips them
const latest = await get<Release>('signalapp/Signal-Desktop/releases/latest');
const official = latest.tag_name.replace(/^v/, '');
parseSignalVersion(official);

const signal = isNewer(official, base) ? official : base;
const releases = await get<Array<Release>>(
  `${GITHUB_REPOSITORY}/releases?per_page=100`
);
// Written by the workflow in the notes of each release
const mark = `signal=${signal} fork=${FORK}`;
const published = releases.some(
  release => !release.draft && release.body?.includes(mark)
);
const version = getNextVersion(
  signal,
  releases.map(release => release.tag_name)
);
const build = !published || FORCE === 'true';

console.log({ base, official, signal, version, published, build });
appendFileSync(
  GITHUB_OUTPUT,
  `signal=${signal}\nversion=${version}\nbuild=${build}\n`
);
