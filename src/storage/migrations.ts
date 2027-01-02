import { DEFAULT_SETTINGS } from '../core';
import { isPlainObject } from '../shared/ipc-contracts';
import type { AppSettings, GameRecord, PlayShelfDatabase, SessionRecord } from '../shared/types';

export const CURRENT_SCHEMA_VERSION = 1;

/** Returns a fresh, empty schema-v1 PlayShelf database. */
export function createEmptyDatabase(settings: AppSettings = DEFAULT_SETTINGS): PlayShelfDatabase {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    games: [],
    sessions: [],
    settings: { ...settings },
  };
}

function sanitizeSettings(raw: unknown): AppSettings {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_SETTINGS };
  }
  const num = (key: keyof AppSettings, fallback: number, min: number, max: number): number => {
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max) {
      return val;
    }
    return fallback;
  };
  const bool = (key: keyof AppSettings, fallback: boolean): boolean => {
    const val = raw[key];
    return typeof val === 'boolean' ? val : fallback;
  };
  const adapterMode = raw['adapterMode'] === 'demo' ? 'demo' : 'auto';

  return {
    idleThresholdMs: num('idleThresholdMs', DEFAULT_SETTINGS.idleThresholdMs, 60_000, 1_800_000),
    pollIntervalMs: num('pollIntervalMs', DEFAULT_SETTINGS.pollIntervalMs, 1_000, 10_000),
    minSessionMs: num('minSessionMs', DEFAULT_SETTINGS.minSessionMs, 0, 300_000),
    coalesceGapMs: num('coalesceGapMs', DEFAULT_SETTINGS.coalesceGapMs, 0, 600_000),
    maxTickDeltaMs: num('maxTickDeltaMs', DEFAULT_SETTINGS.maxTickDeltaMs, 5_000, 300_000),
    launchOnStartup: bool('launchOnStartup', DEFAULT_SETTINGS.launchOnStartup),
    minimizeToTray: bool('minimizeToTray', DEFAULT_SETTINGS.minimizeToTray),
    adapterMode,
  };
}

/**
 * Validates and migrates raw parsed JSON data up to CURRENT_SCHEMA_VERSION.
 * HUMAN-ONLY ZONE: Never silently discard data or downgrade newer schema versions.
 */
export function migrateDatabase(raw: unknown): PlayShelfDatabase {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid PlayShelf database format: expected a JSON object');
  }

  const rawVersion = raw['schemaVersion'];
  if (rawVersion !== undefined && (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 0)) {
    throw new Error('Invalid PlayShelf schemaVersion: expected a non-negative integer');
  }
  const version = rawVersion ?? 0;

  if (version > CURRENT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported database schemaVersion ${version} (max supported: ${CURRENT_SCHEMA_VERSION})`,
    );
  }

  // v0 -> v1: normalize missing top-level arrays and merge default settings.
  const games = Array.isArray(raw['games']) ? (raw['games'] as GameRecord[]) : [];
  const sessions = Array.isArray(raw['sessions']) ? (raw['sessions'] as SessionRecord[]) : [];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    games: games.map((game) => ({
      ...game,
      executablePaths: Array.isArray(game.executablePaths) ? [...game.executablePaths] : [],
      tags: Array.isArray(game.tags) ? [...game.tags] : [],
    })),
    sessions: sessions.map((session) => {
      const buckets: Record<string, number> = {};
      if (isPlainObject(session.dailyBuckets)) {
        for (const [key, value] of Object.entries(session.dailyBuckets)) {
          if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
            buckets[key] = value;
          }
        }
      }
      return { ...session, dailyBuckets: buckets };
    }),
    settings: sanitizeSettings(raw['settings']),
  };
}
