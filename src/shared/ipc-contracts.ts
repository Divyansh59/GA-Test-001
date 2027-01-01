import type { ArtworkScanReport, ArtworkSlot } from './artwork-types';
import type {
  AppInfo,
  AppSettings,
  GameRecord,
  GameSource,
  PlaylogDatabase,
  SessionRecord,
  TrackerState,
} from './types';

/**
 * Allow-listed IPC channel names.
 * HUMAN-ONLY ZONE: Any new channel must be declared here and validated in src/main/ipc-handlers.ts.
 */
export const IPC_CHANNELS = {
  APP_GET_INFO: 'playlog:app:get-info',
  APP_PING: 'playlog:app:ping',
  STATE_GET: 'playlog:state:get',
  TRACKING_TOGGLE_PAUSE: 'playlog:tracking:toggle-pause',
  LIBRARY_RESCAN: 'playlog:library:rescan',
  LIBRARY_ADD_CUSTOM: 'playlog:library:add-custom',
  GAME_UPDATE: 'playlog:game:update',
  GAME_REMOVE: 'playlog:game:remove',
  SESSION_DELETE: 'playlog:session:delete',
  SETTINGS_UPDATE: 'playlog:settings:update',
  DATA_EXPORT: 'playlog:data:export',
  DATA_CLEAR_ALL: 'playlog:data:clear-all',
  WINDOW_MINIMIZE: 'playlog:window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'playlog:window:toggle-maximize',
  WINDOW_CLOSE: 'playlog:window:close',
  WINDOW_IS_MAXIMIZED: 'playlog:window:is-maximized',
  ARTWORK_SCAN_ALL: 'playlog:artwork:scan-all',
  ARTWORK_GET_REPORT: 'playlog:artwork:get-report',
  ARTWORK_SET_MANUAL_MATCH: 'playlog:artwork:set-manual-match',
  ARTWORK_OVERRIDE_LOCAL_FILE: 'playlog:artwork:override-local-file',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

/** Snapshot payload returned from Electron main process to the renderer. */
export interface IpcStateSnapshot {
  database: PlaylogDatabase;
  tracker: {
    state: TrackerState;
    activeGame: GameRecord | null;
    activeSession: SessionRecord | null;
  };
  adapterMode: 'windows-live' | 'demo';
  isTrackingPaused: boolean;
}

export interface GameUpdateIpcPatch {
  title?: string;
  excluded?: boolean;
  idleThresholdOverrideMs?: number | null;
  notes?: string;
  tags?: string[];
}

/** Minimal typed bridge exposed to the sandboxed renderer as window.playlogApi. */
export interface PlaylogApi {
  getAppInfo: () => Promise<AppInfo>;
  ping: () => Promise<'pong'>;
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
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<boolean>;
  closeWindow: () => Promise<void>;
  isWindowMaximized: () => Promise<boolean>;
  scanAllArtwork: (forceRefresh?: boolean) => Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }>;
  getArtworkReport: () => Promise<ArtworkScanReport | null>;
  setManualArtworkMatch: (
    gameId: string,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
  ) => Promise<{ report: ArtworkScanReport; snapshot: IpcStateSnapshot }>;
  overrideArtworkSlotFile: (gameId: string, slot: ArtworkSlot) => Promise<IpcStateSnapshot | null>;
}

/** Runtime guard checking whether an unknown value is a plain object record. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runtime validator ensuring an IPC string argument is non-empty and bounded. */
export function assertBoundedString(value: unknown, maxLength: number, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw new RangeError(`${fieldName} length must be between 1 and ${maxLength}`);
  }
  return trimmed;
}

/** Runtime validator ensuring an IPC numeric argument is finite and within [min, max]. */
export function assertFiniteNumberInRange(
  value: unknown,
  min: number,
  max: number,
  fieldName: string,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${fieldName} must be a finite number`);
  }
  if (value < min || value > max) {
    throw new RangeError(`${fieldName} must be between ${min} and ${max}`);
  }
  return value;
}

/** Type guard verifying an IPC channel string is in the explicit allow-list. */
export function isAllowedIpcChannel(channel: string): channel is IpcChannel {
  return (Object.values(IPC_CHANNELS) as string[]).includes(channel);
}
