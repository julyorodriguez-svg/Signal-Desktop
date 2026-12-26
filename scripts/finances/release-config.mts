// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Where the installed app looks for updates, and the key they must be signed
// with. The private half is only in the FINANCES_UPDATES_PRIVATE_KEY secret of
// the repository; see README.md.
export const UPDATES_URL =
  'https://github.com/julyorodriguez-svg/Signal-Desktop/releases/latest/download';
export const UPDATES_PUBLIC_KEY =
  '05089b51f2443822e23a8e3d949efb28651f89f74320bf87ae817cdefa6546f40d';
