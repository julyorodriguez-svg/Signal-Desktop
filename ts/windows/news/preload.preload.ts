// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { contextBridge, ipcRenderer } from 'electron';
import { MinimalSignalContext } from '../minimalContext.preload.ts';
import type { NewsApiType, NewsStateType } from './types.std.ts';

const News: NewsApiType = {
  getState: () => ipcRenderer.invoke('news:get-state'),
  onStateChanged: listener => {
    ipcRenderer.on('news:state-changed', (_event, state: NewsStateType) => {
      listener(state);
    });
  },
  getImage: id => ipcRenderer.invoke('news:get-image', id),
  open: id => ipcRenderer.invoke('news:open', id),
  refresh: () => ipcRenderer.invoke('news:refresh'),
  close: () => ipcRenderer.invoke('news:close'),
  quit: () => ipcRenderer.invoke('news:quit'),
};

contextBridge.exposeInMainWorld('News', News);
contextBridge.exposeInMainWorld('SignalContext', MinimalSignalContext);
