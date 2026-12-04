// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { contextBridge, ipcRenderer } from 'electron';
import { MinimalSignalContext } from '../minimalContext.preload.ts';
import type { AppLockApiType } from './types.std.ts';

const AppLock: AppLockApiType = {
  getState: () => ipcRenderer.invoke('app-lock:get-state'),
  unlock: pin => ipcRenderer.invoke('app-lock:unlock', pin),
  setup: (pin, timeoutMinutes) =>
    ipcRenderer.invoke('app-lock:setup', pin, timeoutMinutes),
  change: (currentPin, newPin, timeoutMinutes) =>
    ipcRenderer.invoke('app-lock:change', currentPin, newPin, timeoutMinutes),
};

contextBridge.exposeInMainWorld('AppLock', AppLock);
contextBridge.exposeInMainWorld('SignalContext', MinimalSignalContext);
