import type { GameArtworkRecord } from '../shared/artwork-types';
import type {
  AppSettings,
  DiscoveredGame,
  GameRecord,
  PlayShelfDatabase,
  SessionRecord,
} from '../shared/types';

export interface AddCustomGameInput {
  title: string;
  executablePath: string;
  installDir?: string;
  tags?: string[];
}

export interface GameUpdatePatch {
  title?: string;
  excluded?: boolean;
  idleThresholdOverrideMs?: number | null;
  notes?: string;
  tags?: string[];
  artwork?: GameArtworkRecord;
}

/**
 * Storage repository interface.
 * Keeps persistence backend-agnostic so JsonFileStore can later be swapped for SqliteStore.
 *
 * HUMAN-ONLY ZONE: Methods marked destructive (`removeGame`, `deleteSession`, `clearAllData`)
 * permanently mutate user history and require UI confirmation before invocation.
 */
export interface PlayShelfStore {
  init(): Promise<{ database: PlayShelfDatabase; recoveredSessions: number }>;
  getState(): Promise<PlayShelfDatabase>;
  upsertGames(games: readonly DiscoveredGame[], nowMs: number): Promise<GameRecord[]>;
  addCustomGame(input: AddCustomGameInput, nowMs: number): Promise<GameRecord>;
  updateGame(gameId: string, patch: GameUpdatePatch, nowMs: number): Promise<GameRecord>;
  /** Destructive: removes a game and cascades deletion of its sessions. */
  removeGame(gameId: string): Promise<boolean>;
  saveSession(session: SessionRecord): Promise<SessionRecord>;
  /** Destructive: permanently deletes one session record by ID. */
  deleteSession(sessionId: string): Promise<boolean>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  exportData(format: 'json' | 'csv'): Promise<string>;
  /** Destructive: clears all games and sessions while preserving settings. */
  clearAllData(): Promise<PlayShelfDatabase>;
}
