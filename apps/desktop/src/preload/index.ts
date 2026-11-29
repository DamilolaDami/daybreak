// Sandboxed. Exposes two functions and two static flags, nothing else (AGENTS.md §3).
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { channels, type AppEvent, type Channel, type Input } from '@daybreak/contracts';
import type { DaybreakBridge } from '../shared/bridge';

const allowed = new Set<string>(channels);

const bridge: DaybreakBridge = {
  // macOS windows are transparent with vibrancy (see create-window.ts).
  chrome: { translucent: process.platform === 'darwin', platform: process.platform },
  invoke: <C extends Channel>(channel: C, input: Input<C>) => {
    if (!allowed.has(channel)) return Promise.reject(new Error(`Unknown channel ${channel}`));
    return ipcRenderer.invoke(channel, input);
  },
  onEvent: (cb) => {
    const listener = (_: IpcRendererEvent, e: AppEvent) => cb(e);
    ipcRenderer.on('app:event', listener);
    return () => ipcRenderer.removeListener('app:event', listener);
  },
};

contextBridge.exposeInMainWorld('daybreak', bridge);
