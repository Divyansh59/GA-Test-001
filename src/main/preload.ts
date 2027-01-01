import { contextBridge, ipcRenderer } from 'electron';
import type { PlaylogApi } from '../shared/ipc-contracts';
import type { AppInfo } from '../shared/types';

/**
 * HUMAN-ONLY ZONE: Electron sandboxed preload bridge.
 *
 * Invariant: With `sandbox: true`, preload must not import local runtime modules.
 * Channel literals here are verified against IPC_CHANNELS by tests/unit/ipc-contracts.test.ts.
 */
const api: PlaylogApi = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('playlog:app:get-info') as Promise<AppInfo>,
  ping: (): Promise<'pong'> => ipcRenderer.invoke('playlog:app:ping') as Promise<'pong'>,
};

contextBridge.exposeInMainWorld('playlogApi', api);
