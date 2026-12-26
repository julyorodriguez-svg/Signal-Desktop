// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Signs an installer the way ts/updater/signature.node.ts checks it:
//
//   node sign-release.mts <installer> <version>
//
// The private key comes in FINANCES_UPDATES_PRIVATE_KEY. This runs in a job of
// its own that only installs libsignal, away from the rest of dependencies.

import { createHash } from 'node:crypto';
import { createReadStream, writeFileSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { PrivateKey, PublicKey } from '@signalapp/libsignal-client';
import { UPDATES_PUBLIC_KEY } from './release-config.mts';

const [file, version] = process.argv.slice(2);
const privateKeyHex = process.env.FINANCES_UPDATES_PRIVATE_KEY?.trim();
if (file == null || version == null) {
  throw new Error('Usage: sign-release.mts <installer> <version>');
}
if (!privateKeyHex) {
  throw new Error(
    'The FINANCES_UPDATES_PRIVATE_KEY secret is missing in the repository'
  );
}

const hash = createHash('sha256');
await pipeline(createReadStream(file), hash);
const message = Buffer.from(`${hash.digest('hex')}-${version}`);

const signature = PrivateKey.deserialize(
  Buffer.from(privateKeyHex, 'hex')
).sign(message);
// A signature the installed app would refuse must not be published
if (
  !PublicKey.deserialize(Buffer.from(UPDATES_PUBLIC_KEY, 'hex')).verify(
    message,
    signature
  )
) {
  throw new Error('The secret does not match the public key of the app');
}
writeFileSync(`${file}.sig`, Buffer.from(signature).toString('hex'));
console.log(`Signed ${file}`);
