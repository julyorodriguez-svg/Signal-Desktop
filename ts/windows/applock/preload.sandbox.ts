// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { contextBridge, ipcRenderer } from 'electron';
import { MinimalSignalContext } from '../minimalContext.sandbox.ts';
import type { AppLockApiType } from './types.std.ts';

const AppLock: AppLockApiType = {
  getState: () => ipcRenderer.invoke('app-lock:get-state'),
  unlock: secret => ipcRenderer.invoke('app-lock:unlock', secret),
  unlockWithFace: descriptor =>
    ipcRenderer.invoke('app-lock:face-unlock', descriptor),
  getFaceModel: net => ipcRenderer.invoke('app-lock:get-face-model', net),
  setup: settings => ipcRenderer.invoke('app-lock:setup', settings),
  openSettings: secret => ipcRenderer.invoke('app-lock:open-settings', secret),
  closeSettings: () => ipcRenderer.invoke('app-lock:close-settings'),
  change: settings => ipcRenderer.invoke('app-lock:change', settings),
  setFace: descriptors => ipcRenderer.invoke('app-lock:set-face', descriptors),
  setIcon: iconId => ipcRenderer.invoke('app-lock:set-icon', iconId),
  resize: (height, wide) => ipcRenderer.invoke('app-lock:resize', height, wide),
};

contextBridge.exposeInMainWorld('AppLock', AppLock);
contextBridge.exposeInMainWorld('SignalContext', MinimalSignalContext);
