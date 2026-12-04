// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { contextBridge, ipcRenderer } from 'electron';
import { MinimalSignalContext } from '../minimalContext.preload.ts';
import type { AppLockApiType } from './types.std.ts';

const AppLock: AppLockApiType = {
  getState: () => ipcRenderer.invoke('app-lock:get-state'),
  unlock: secret => ipcRenderer.invoke('app-lock:unlock', secret),
  unlockWithFace: descriptor =>
    ipcRenderer.invoke('app-lock:face-unlock', descriptor),
  getFaceModel: net => ipcRenderer.invoke('app-lock:get-face-model', net),
  setFace: (descriptors, currentSecret) =>
    ipcRenderer.invoke('app-lock:set-face', descriptors, currentSecret),
  setup: settings => ipcRenderer.invoke('app-lock:setup', settings),
  change: (currentSecret, settings) =>
    ipcRenderer.invoke('app-lock:change', currentSecret, settings),
  setIcon: (iconId, currentSecret) =>
    ipcRenderer.invoke('app-lock:set-icon', iconId, currentSecret),
  resize: height => ipcRenderer.invoke('app-lock:resize', height),
};

contextBridge.exposeInMainWorld('AppLock', AppLock);
contextBridge.exposeInMainWorld('SignalContext', MinimalSignalContext);
