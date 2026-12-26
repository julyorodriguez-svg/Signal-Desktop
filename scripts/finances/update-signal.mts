// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Moves the working copy from the version of Signal it is based on to another
// one, keeping the changes of the fork:
//
//   node scripts/finances/update-signal.mts 8.40.0 [--check]
//
// It is a three-way merge of the files, without needing the history. Exits
// with code 2, and changes nothing, if there are conflicts to solve by hand.
// With --check it only looks for them.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { addToPackageJson } from './package-additions.mts';
import { parseSignalVersion } from './version.mts';

const UPSTREAM = 'https://github.com/signalapp/Signal-Desktop.git';
// Not merged: upstream's version is taken, plus what the fork adds
const REGENERATED = new Set(['package.json', 'pnpm-lock.yaml']);

function git(...args: ReadonlyArray<string>): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
}

const [target, option] = process.argv.slice(2);
if (target == null || (option != null && option !== '--check')) {
  throw new Error('Usage: update-signal.mts <version> [--check]');
}
parseSignalVersion(target);

const { version: base } = JSON.parse(git('show', 'HEAD:package.json')) as {
  version: string;
};
if (base === target) {
  console.log(`Already based on Signal ${target}`);
  process.exit(0);
}
if (option == null && git('status', '--porcelain', '-uno').trim() !== '') {
  throw new Error('There are uncommitted changes');
}

// Only where the history is already missing, as in CI: in a complete clone,
// --depth would cut it
const isShallow = git('rev-parse', '--is-shallow-repository').trim() === 'true';
for (const version of [base, target]) {
  git(
    'fetch',
    '--quiet',
    '--no-tags',
    ...(isShallow ? ['--depth=1'] : []),
    UPSTREAM,
    `+refs/tags/v${version}:refs/finances/v${version}`
  );
}

const merge = spawnSync(
  'git',
  [
    'merge-tree',
    '--write-tree',
    '--name-only',
    '--no-messages',
    `--merge-base=refs/finances/v${base}`,
    'HEAD',
    `refs/finances/v${target}`,
  ],
  { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
);
if (merge.status !== 0 && merge.status !== 1) {
  throw new Error(`git merge-tree failed: ${merge.stderr}`);
}
const [tree, ...files] = merge.stdout.split('\n').filter(Boolean);
if (tree == null) {
  throw new Error('git merge-tree returned nothing');
}
const conflicts = files.filter(file => !REGENERATED.has(file));
if (conflicts.length > 0) {
  console.error(`Conflicts moving from Signal ${base} to ${target}:`);
  for (const file of conflicts) {
    console.error(`  ${file}`);
  }
  process.exit(2);
}
console.log(`No conflicts moving from Signal ${base} to ${target}`);

if (option == null) {
  git('read-tree', '-u', '--reset', tree);
  const read = (file: string) =>
    git('show', `refs/finances/v${target}:${file}`);
  writeFileSync('package.json', addToPackageJson(read('package.json')));
  writeFileSync('pnpm-lock.yaml', read('pnpm-lock.yaml'));
  // Adds the dependencies of the fork to upstream's lockfile
  execFileSync(
    'pnpm install --lockfile-only --no-frozen-lockfile --ignore-scripts',
    {
      shell: true,
      stdio: 'inherit',
      // Packages of upstream deprecated after its release would stop the update.
      // It only skips that notice, not the supply-chain checks of pnpm
      env: { ...process.env, SKIP_DEPRECATED_CHECK: '1' },
    }
  );
  if (
    !readFileSync('pnpm-lock.yaml', 'utf8').includes('@vladmandic/face-api')
  ) {
    throw new Error('The lockfile was not updated');
  }
}
