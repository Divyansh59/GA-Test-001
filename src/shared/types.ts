import type { GameArtworkRecord } from './artwork-types';

/** Supported game installation sources. */
export type GameSource = 'steam' | 'epic' | 'gog' | 'xbox' | 'custom';

/** Deterministic states of the active playtime tracking engine. */
export type TrackerState =
  | 'stopped'
  | 'active'
  | 'idle-paused'
  | 'focus-lost-grace'
  | 'manual-paused';

/** Normalized foreground/idle snapshot passed to the tracking engine on each poll tick. */
export interface TrackerSnapshot {
  timestampMs: number;
  foregroundExePath: string | null;
  foregroundProcessName: string | null;
  foregroundWindowTitle: string | null;
  idleDurationMs: number;
  isTrackingPaused: boolean;
}

/** Game metadata emitted by a launcher discovery adapter. */
export interface DiscoveredGame {
  externalId: string;
  source: GameSource;
  title: string;
  installDir: string;
  executableHints: string[];
  iconPath?: string;
}

/** Persisted library record for a tracked game. */
export interface GameRecord {
  id: string;
  title: string;
  source: GameSource;
  installDir: string;
  executablePaths: string[];
  excluded: boolean;
  idleThresholdOverrideMs: number | null;
  notes: string;
  tags: string[];
  artwork?: GameArtworkRecord;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Persisted active playtime session record. */
export interface SessionRecord {
  id: string;
  gameId: string;
  startedAtMs: number;
  endedAtMs: number | null;
  lastCheckpointAtMs: number;
  activeMs: number;
  idleExcludedMs: number;
  dailyBuckets: Record<string, number>;
  status: 'active' | 'completed' | 'recovered';
}

/** User-configurable tracking and application preferences. */
export interface AppSettings {
  idleThresholdMs: number;
  pollIntervalMs: number;
  minSessionMs: number;
  coalesceGapMs: number;
  maxTickDeltaMs: number;
  launchOnStartup: boolean;
  minimizeToTray: boolean;
  adapterMode: 'auto' | 'demo';
}

/** Root persisted schema (version 1). */
export interface PlayShelfDatabase {
  schemaVersion: 1;
  games: GameRecord[];
  sessions: SessionRecord[];
  settings: AppSettings;
}

/** Runtime metadata returned to the renderer over IPC. */
export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  adapterMode: 'windows-live' | 'demo';
}
