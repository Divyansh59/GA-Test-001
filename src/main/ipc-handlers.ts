import type { IpcMain } from 'electron';
import {
  assertBoundedString,
  assertFiniteNumberInRange,
  IPC_CHANNELS,
  isPlainObject,
  type GameUpdateIpcPatch,
  type IpcStateSnapshot,
} from '../shared/ipc-contracts';
import { ARTWORK_SLOTS, type ArtworkScanReport, type ArtworkSlot } from '../shared/artwork-types';
import type { AppInfo, AppSettings, GameSource } from '../shared/types';

const ALLOWED_OVERRIDE_SOURCES: ReadonlySet<string> = new Set([
  'steam',
  'epic',
  'gog',
  'xbox',
  'custom',
  'igdb',
]);

export interface IpcHandlerDeps {
  getAppInfo: () => AppInfo;
  getState: () => Promise<IpcStateSnapshot>;
  togglePauseTracking: () => Promise<IpcStateSnapshot>;
  rescanLibrary: () => Promise<{ scannedCount: number; snapshot: IpcStateSnapshot }>;
  addCustomGame: (title: string, executablePath: string) => Promise<IpcStateSnapshot>;
  updateGame: (gameId: string, patch: GameUpdateIpcPatch) => Promise<IpcStateSnapshot>;
  removeGame: (gameId: string) => Promise<IpcStateSnapshot>;
  deleteSession: (sessionId: string) => Promise<IpcStateSnapshot>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<IpcStateSnapshot>;
  exportData: (format: 'json' | 'csv') => Promise<string>;
  clearAllData: () => Promise<IpcStateSnapshot>;
  minimizeWindow: () => void;
  toggleMaximizeWindow: () => boolean;
  closeWindow: () => void;
  isWindowMaximized: () => boolean;
  scanAllArtwork: (forceRefresh?: boolean) => Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }>;
  getArtworkReport: () => Promise<ArtworkScanReport | null>;
  setManualArtworkMatch: (
    gameId: string,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
  ) => Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }>;
  overrideArtworkSlotFile: (gameId: string, slot: ArtworkSlot) => Promise<IpcStateSnapshot | null>;
}

function validateGameUpdatePatch(raw: unknown): GameUpdateIpcPatch {
  if (!isPlainObject(raw)) {
    throw new TypeError('game update patch must be an object');
  }
  const patch: GameUpdateIpcPatch = {};
  if (raw['title'] !== undefined) {
    patch.title = assertBoundedString(raw['title'], 120, 'title');
  }
  if (raw['excluded'] !== undefined) {
    if (typeof raw['excluded'] !== 'boolean') {
      throw new TypeError('excluded must be a boolean');
    }
    patch.excluded = raw['excluded'];
  }
  if (raw['idleThresholdOverrideMs'] !== undefined) {
    patch.idleThresholdOverrideMs =
      raw['idleThresholdOverrideMs'] === null
        ? null
        : assertFiniteNumberInRange(
            raw['idleThresholdOverrideMs'],
            60_000,
            1_800_000,
            'idleThresholdOverrideMs',
          );
  }
  if (raw['notes'] !== undefined) {
    if (typeof raw['notes'] !== 'string' || raw['notes'].length > 4_000) {
      throw new RangeError('notes must be a string up to 4000 characters');
    }
    patch.notes = raw['notes'];
  }
  if (raw['tags'] !== undefined) {
    if (!Array.isArray(raw['tags']) || raw['tags'].length > 20) {
      throw new RangeError('tags must be an array of up to 20 strings');
    }
    patch.tags = raw['tags'].map((tag) => assertBoundedString(tag, 40, 'tag'));
  }
  return patch;
}

function validateSettingsPatch(raw: unknown): Partial<AppSettings> {
  if (!isPlainObject(raw)) {
    throw new TypeError('settings patch must be an object');
  }
  const patch: Partial<AppSettings> = {};
  if (raw['idleThresholdMs'] !== undefined) {
    patch.idleThresholdMs = assertFiniteNumberInRange(raw['idleThresholdMs'], 60_000, 1_800_000, 'idleThresholdMs');
  }
  if (raw['pollIntervalMs'] !== undefined) {
    patch.pollIntervalMs = assertFiniteNumberInRange(raw['pollIntervalMs'], 1_000, 10_000, 'pollIntervalMs');
  }
  if (raw['minSessionMs'] !== undefined) {
    patch.minSessionMs = assertFiniteNumberInRange(raw['minSessionMs'], 0, 300_000, 'minSessionMs');
  }
  if (raw['coalesceGapMs'] !== undefined) {
    patch.coalesceGapMs = assertFiniteNumberInRange(raw['coalesceGapMs'], 0, 600_000, 'coalesceGapMs');
  }
  if (raw['maxTickDeltaMs'] !== undefined) {
    patch.maxTickDeltaMs = assertFiniteNumberInRange(raw['maxTickDeltaMs'], 5_000, 300_000, 'maxTickDeltaMs');
  }
  if (raw['launchOnStartup'] !== undefined) {
    if (typeof raw['launchOnStartup'] !== 'boolean') {
      throw new TypeError('launchOnStartup must be a boolean');
    }
    patch.launchOnStartup = raw['launchOnStartup'];
  }
  if (raw['minimizeToTray'] !== undefined) {
    if (typeof raw['minimizeToTray'] !== 'boolean') {
      throw new TypeError('minimizeToTray must be a boolean');
    }
    patch.minimizeToTray = raw['minimizeToTray'];
  }
  if (raw['adapterMode'] !== undefined) {
    if (raw['adapterMode'] !== 'auto' && raw['adapterMode'] !== 'demo') {
      throw new TypeError('adapterMode must be "auto" or "demo"');
    }
    patch.adapterMode = raw['adapterMode'];
  }
  return patch;
}

/**
 * Registers all allow-listed IPC handlers with strict boundary validation.
 * HUMAN-ONLY ZONE: Never trust renderer payloads without runtime validation.
 */
export function registerIpcHandlers(ipcMain: IpcMain, deps: IpcHandlerDeps): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (): AppInfo => deps.getAppInfo());
  ipcMain.handle(IPC_CHANNELS.APP_PING, (): 'pong' => 'pong');
  ipcMain.handle(IPC_CHANNELS.STATE_GET, () => deps.getState());
  ipcMain.handle(IPC_CHANNELS.TRACKING_TOGGLE_PAUSE, () => deps.togglePauseTracking());
  ipcMain.handle(IPC_CHANNELS.LIBRARY_RESCAN, () => deps.rescanLibrary());
  ipcMain.handle(IPC_CHANNELS.LIBRARY_ADD_CUSTOM, (_event, title: unknown, exePath: unknown) =>
    deps.addCustomGame(
      assertBoundedString(title, 120, 'title'),
      assertBoundedString(exePath, 500, 'executablePath'),
    ),
  );
  ipcMain.handle(IPC_CHANNELS.GAME_UPDATE, (_event, gameId: unknown, patch: unknown) =>
    deps.updateGame(assertBoundedString(gameId, 200, 'gameId'), validateGameUpdatePatch(patch)),
  );
  ipcMain.handle(IPC_CHANNELS.GAME_REMOVE, (_event, gameId: unknown) =>
    deps.removeGame(assertBoundedString(gameId, 200, 'gameId')),
  );
  ipcMain.handle(IPC_CHANNELS.SESSION_DELETE, (_event, sessionId: unknown) =>
    deps.deleteSession(assertBoundedString(sessionId, 200, 'sessionId')),
  );
  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_event, patch: unknown) =>
    deps.updateSettings(validateSettingsPatch(patch)),
  );
  ipcMain.handle(IPC_CHANNELS.DATA_EXPORT, (_event, format: unknown) => {
    if (format !== 'json' && format !== 'csv') {
      throw new TypeError('export format must be "json" or "csv"');
    }
    return deps.exportData(format);
  });
  ipcMain.handle(IPC_CHANNELS.DATA_CLEAR_ALL, () => deps.clearAllData());
  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    deps.minimizeWindow();
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, () => deps.toggleMaximizeWindow());
  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
    deps.closeWindow();
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, () => deps.isWindowMaximized());
  ipcMain.handle(IPC_CHANNELS.ARTWORK_SCAN_ALL, (_event, forceRefresh: unknown) => {
    if (forceRefresh !== undefined && typeof forceRefresh !== 'boolean') {
      throw new TypeError('forceRefresh must be a boolean');
    }
    return deps.scanAllArtwork(forceRefresh);
  });
  ipcMain.handle(IPC_CHANNELS.ARTWORK_GET_REPORT, () => deps.getArtworkReport());
  ipcMain.handle(
    IPC_CHANNELS.ARTWORK_SET_MANUAL_MATCH,
    (_event, gameId: unknown, overrideSource: unknown, overrideStoreId: unknown) => {
      if (typeof overrideSource !== 'string' || !ALLOWED_OVERRIDE_SOURCES.has(overrideSource)) {
        throw new TypeError('overrideSource must be a supported game source or "igdb"');
      }
      return deps.setManualArtworkMatch(
        assertBoundedString(gameId, 200, 'gameId'),
        overrideSource as GameSource | 'igdb',
        assertBoundedString(overrideStoreId, 120, 'overrideStoreId'),
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.ARTWORK_OVERRIDE_LOCAL_FILE,
    (_event, gameId: unknown, slot: unknown) => {
      if (typeof slot !== 'string' || !(ARTWORK_SLOTS as readonly string[]).includes(slot)) {
        throw new TypeError('slot must be one of cover, hero, logo, or icon');
      }
      return deps.overrideArtworkSlotFile(
        assertBoundedString(gameId, 200, 'gameId'),
        slot as ArtworkSlot,
      );
    },
  );
}
