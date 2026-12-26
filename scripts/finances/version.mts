// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// The updater only installs versions with a higher number, and the fork may
// publish several builds of the same version of Signal. The last number holds
// both: the second build of 8.39.3 is 8.39.302.
const MAX_REVISION = 99;

export function parseSignalVersion(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Not a stable version: ${version}`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function getFinancesVersion(signal: string, revision: number): string {
  const [major, minor, patch] = parseSignalVersion(signal);
  if (!Number.isInteger(revision) || revision < 1 || revision > MAX_REVISION) {
    throw new Error(`Invalid revision: ${revision}`);
  }
  return `${major}.${minor}.${patch * 100 + revision}`;
}

// `tags` are the ones of earlier releases, like finances-v8.39.301
export function getNextVersion(
  signal: string,
  tags: ReadonlyArray<string>
): string {
  let revision = 1;
  while (tags.includes(`finances-v${getFinancesVersion(signal, revision)}`)) {
    revision += 1;
  }
  return getFinancesVersion(signal, revision);
}

export function isNewer(a: string, b: string): boolean {
  const left = parseSignalVersion(a);
  const right = parseSignalVersion(b);
  for (const [index, value] of left.entries()) {
    const other = right[index] ?? 0;
    if (value !== other) {
      return value > other;
    }
  }
  return false;
}
