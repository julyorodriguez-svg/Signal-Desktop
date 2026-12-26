// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Creates the pair of keys that signs the updates. The private one goes to the
// given file, which must be outside of the repository, and is never printed:
//
//   node scripts/finances/generate-keys.mts <file>

import { writeFileSync } from 'node:fs';
import { PrivateKey } from '@signalapp/libsignal-client';

const [file] = process.argv.slice(2);
if (file == null) {
  throw new Error('Usage: generate-keys.mts <file>');
}
const key = PrivateKey.generate();
writeFileSync(file, Buffer.from(key.serialize()).toString('hex'), {
  // Never replaces a key that may be in use
  flag: 'wx',
  mode: 0o600,
});
console.log(
  `Public key: ${Buffer.from(key.getPublicKey().serialize()).toString('hex')}`
);
