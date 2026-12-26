// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// Fork-only bundles. They are apart from rolldown.config.ts so that upstream
// changes there rarely conflict with the fork.

export const financesPreload = {
  'preload/applock': 'ts/windows/applock/preload.sandbox.ts',
  'preload/news': 'ts/windows/news/preload.sandbox.ts',
};

export const financesDOM = {
  'dom/applock': 'ts/windows/applock/start.dom.ts',
  'dom/news': 'ts/windows/news/start.dom.ts',
};
