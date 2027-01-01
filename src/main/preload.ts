import { contextBridge, ipcRenderer } from 'electron';
import type { ArtworkScanReport, ArtworkSlot } from '../shared/artwork-types';
import type { GameUpdateIpcPatch, IpcStateSnapshot, PlaylogApi } from '../shared/ipc-contracts';
import type { AppInfo, AppSettings, GameSource } from '../shared/types';

/**
 * HUMAN-ONLY ZONE: Electron sandboxed preload bridge.
 *
 * Invariant: With `sandbox: true`, preload must not import local runtime modules.
 * Channel literals here are verified against IPC_CHANNELS by tests/unit/ipc-contracts.test.ts.
 */
const api: PlaylogApi = {
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke('playlog:app:get-info') as Promise<AppInfo>,
  ping: (): Promise<'pong'> => ipcRenderer.invoke('playlog:app:ping') as Promise<'pong'>,
  getState: (): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:state:get') as Promise<IpcStateSnapshot>,
  togglePauseTracking: (): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:tracking:toggle-pause') as Promise<IpcStateSnapshot>,
  rescanLibrary: (): Promise<{ scannedCount: number; snapshot: IpcStateSnapshot }> =>
    ipcRenderer.invoke('playlog:library:rescan') as Promise<{
      scannedCount: number;
      snapshot: IpcStateSnapshot;
    }>,
  addCustomGame: (title: string, executablePath: string): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:library:add-custom', title, executablePath) as Promise<IpcStateSnapshot>,
  updateGame: (gameId: string, patch: GameUpdateIpcPatch): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:game:update', gameId, patch) as Promise<IpcStateSnapshot>,
  removeGame: (gameId: string): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:game:remove', gameId) as Promise<IpcStateSnapshot>,
  deleteSession: (sessionId: string): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:session:delete', sessionId) as Promise<IpcStateSnapshot>,
  updateSettings: (patch: Partial<AppSettings>): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:settings:update', patch) as Promise<IpcStateSnapshot>,
  exportData: (format: 'json' | 'csv'): Promise<string> =>
    ipcRenderer.invoke('playlog:data:export', format) as Promise<string>,
  clearAllData: (): Promise<IpcStateSnapshot> =>
    ipcRenderer.invoke('playlog:data:clear-all') as Promise<IpcStateSnapshot>,
  minimizeWindow: (): Promise<void> =>
    ipcRenderer.invoke('playlog:window:minimize') as Promise<void>,
  toggleMaximizeWindow: (): Promise<boolean> =>
    ipcRenderer.invoke('playlog:window:toggle-maximize') as Promise<boolean>,
  closeWindow: (): Promise<void> => ipcRenderer.invoke('playlog:window:close') as Promise<void>,
  isWindowMaximized: (): Promise<boolean> =>
    ipcRenderer.invoke('playlog:window:is-maximized') as Promise<boolean>,
  scanAllArtwork: (
    forceRefresh?: boolean,
  ): Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }> =>
    ipcRenderer.invoke('playlog:artwork:scan-all', forceRefresh) as Promise<{
      report: ArtworkScanReport;
      snapshot: IpcStateSnapshot;
    }>,
  getArtworkReport: (): Promise<ArtworkScanReport | null> =>
    ipcRenderer.invoke('playlog:artwork:get-report') as Promise<ArtworkScanReport | null>,
  setManualArtworkMatch: (
    gameId: string,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
  ): Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }> =>
    ipcRenderer.invoke('playlog:artwork:set-manual-match', gameId, overrideSource, overrideStoreId) as Promise<{
      report: ArtworkScanReport;
      snapshot: IpcStateSnapshot;
    }>,
  overrideArtworkSlotFile: (
    gameId: string,
    slot: ArtworkSlot,
  ): Promise<IpcStateSnapshot | null> =>
    ipcRenderer.invoke('playlog:artwork:override-local-file', gameId, slot) as Promise<IpcStateSnapshot | null>,
};

contextBridge.exposeInMainWorld('playlogApi', api);
