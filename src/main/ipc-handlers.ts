import type { IpcMain } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc-contracts';
import type { AppInfo } from '../shared/types';

export interface IpcHandlerDeps {
  getAppInfo: () => AppInfo;
}

/**
 * Registers all allow-listed IPC handlers on the Electron main process.
 * HUMAN-ONLY ZONE: Validate every payload before mutating state or touching OS resources.
 */
export function registerIpcHandlers(ipcMain: IpcMain, deps: IpcHandlerDeps): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (): AppInfo => deps.getAppInfo());
  ipcMain.handle(IPC_CHANNELS.APP_PING, (): 'pong' => 'pong');
}
