import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { normalizePath, recoverUnclosedSessions } from '../core';
import { assertBoundedString, assertFiniteNumberInRange } from '../shared/ipc-contracts';
import type {
  AppSettings,
  DiscoveredGame,
  GameRecord,
  PlayShelfDatabase,
  SessionRecord,
} from '../shared/types';
import { exportToCsv, exportToJson } from './exporters';
import { createEmptyDatabase, migrateDatabase } from './migrations';
import type { AddCustomGameInput, GameUpdatePatch, PlayShelfStore } from './store-interface';

const RENAME_MAX_RETRIES = 3;
const RETRY_DELAY_MS = 25;

let tempSequence = 0;

function cloneDatabase(db: PlayShelfDatabase): PlayShelfDatabase {
  return {
    schemaVersion: db.schemaVersion,
    games: db.games.map((g) => ({
      ...g,
      executablePaths: [...g.executablePaths],
      tags: [...g.tags],
    })),
    sessions: db.sessions.map((s) => ({
      ...s,
      dailyBuckets: { ...s.dailyBuckets },
    })),
    settings: { ...db.settings },
  };
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  tempSequence += 1;
  const tmpPath = `${filePath}.${process.pid}.${tempSequence}.tmp`;
  const handle = await open(tmpPath, 'w', 0o600);
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await unlink(tmpPath).catch(() => undefined);
    throw error;
  }
  await handle.close();

  for (let attempt = 1; attempt <= RENAME_MAX_RETRIES; attempt += 1) {
    try {
      await rename(tmpPath, filePath);
      return;
    } catch (error) {
      const code = getErrorCode(error);
      const isWindowsLock = code === 'EPERM' || code === 'EBUSY';
      if (!isWindowsLock || attempt === RENAME_MAX_RETRIES) {
        await unlink(tmpPath).catch(() => undefined);
        throw error;
      }
      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
}

function mergeExecutablePaths(existing: readonly string[], incoming: readonly string[]): string[] {
  const merged = new Set<string>();
  for (const item of [...existing, ...incoming]) {
    const norm = normalizePath(item);
    if (norm.length > 0) {
      merged.add(norm);
    }
  }
  return [...merged];
}

function deriveInstallDir(executablePath: string, explicitInstallDir?: string): string {
  if (explicitInstallDir && explicitInstallDir.trim().length > 0) {
    return normalizePath(explicitInstallDir);
  }
  const normalized = normalizePath(executablePath);
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash > 0 ? normalized.slice(0, lastSlash) : normalized;
}

/**
 * Atomic schema-versioned JSON repository.
 *
 * HUMAN-ONLY ZONE: Contains destructive mutation methods (`removeGame`, `deleteSession`,
 * `clearAllData`) and preserves corrupt files as backups rather than overwriting them.
 */
export class JsonFileStore implements PlayShelfStore {
  private database: PlayShelfDatabase = createEmptyDatabase();
  private initialized = false;
  private lockChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async init(): Promise<{ database: PlayShelfDatabase; recoveredSessions: number }> {
    return this.withLock(async () => {
      try {
        const rawText = await readFile(this.filePath, 'utf8');
        let parsed: unknown;
        try {
          parsed = JSON.parse(rawText);
        } catch (parseError) {
          const backupPath = `${this.filePath}.corrupt-${Date.now()}`;
          await copyFile(this.filePath, backupPath).catch(() => undefined);
          throw new Error(
            `Corrupt PlayShelf database JSON (backup preserved at ${backupPath}): ${parseError instanceof Error ? parseError.message : String(parseError)}`,
            { cause: parseError },
          );
        }
        const migrated = migrateDatabase(parsed);
        const recovery = recoverUnclosedSessions(migrated.sessions);
        this.database = {
          ...migrated,
          sessions: recovery.sessions,
        };
        if (recovery.recoveredCount > 0) {
          await this.persist();
        }
        this.initialized = true;
        return {
          database: cloneDatabase(this.database),
          recoveredSessions: recovery.recoveredCount,
        };
      } catch (error) {
        if (getErrorCode(error) === 'ENOENT') {
          this.database = createEmptyDatabase();
          await this.persist();
          this.initialized = true;
          return { database: cloneDatabase(this.database), recoveredSessions: 0 };
        }
        throw error;
      }
    });
  }

  async getState(): Promise<PlayShelfDatabase> {
    this.ensureInitialized();
    return this.withLock(() => Promise.resolve(cloneDatabase(this.database)));
  }

  async upsertGames(games: readonly DiscoveredGame[], nowMs: number): Promise<GameRecord[]> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const byId = new Map(this.database.games.map((g) => [g.id, g]));
      const updated: GameRecord[] = [];

      for (const discovered of games) {
        const id = `${discovered.source}:${discovered.externalId}`;
        const existing = byId.get(id);
        const record: GameRecord = existing
          ? {
              ...existing,
              title: discovered.title.trim(),
              installDir: normalizePath(discovered.installDir),
              executablePaths: mergeExecutablePaths(existing.executablePaths, discovered.executableHints),
              updatedAtMs: nowMs,
            }
          : {
              id,
              title: discovered.title.trim(),
              source: discovered.source,
              installDir: normalizePath(discovered.installDir),
              executablePaths: mergeExecutablePaths([], discovered.executableHints),
              excluded: false,
              idleThresholdOverrideMs: null,
              notes: '',
              tags: [],
              createdAtMs: nowMs,
              updatedAtMs: nowMs,
            };
        byId.set(id, record);
        updated.push({ ...record, executablePaths: [...record.executablePaths], tags: [...record.tags] });
      }

      this.database.games = [...byId.values()];
      await this.persist();
      return updated;
    });
  }

  async addCustomGame(input: AddCustomGameInput, nowMs: number): Promise<GameRecord> {
    this.ensureInitialized();
    const title = assertBoundedString(input.title, 120, 'title');
    const exePath = assertBoundedString(input.executablePath, 500, 'executablePath');
    const normalizedExe = normalizePath(exePath);
    const installDir = deriveInstallDir(exePath, input.installDir);
    const tags = (input.tags ?? []).map((t) => t.trim()).filter((t) => t.length > 0);

    return this.withLock(async () => {
      const record: GameRecord = {
        id: `custom:${randomUUID()}`,
        title,
        source: 'custom',
        installDir,
        executablePaths: [normalizedExe],
        excluded: false,
        idleThresholdOverrideMs: null,
        notes: '',
        tags,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      this.database.games.push(record);
      await this.persist();
      return { ...record, executablePaths: [...record.executablePaths], tags: [...record.tags] };
    });
  }

  async updateGame(gameId: string, patch: GameUpdatePatch, nowMs: number): Promise<GameRecord> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const index = this.database.games.findIndex((g) => g.id === gameId);
      const existing = this.database.games[index];
      if (index === -1 || !existing) {
        throw new Error(`Game not found: ${gameId}`);
      }

      const nextIdleOverride =
        patch.idleThresholdOverrideMs === undefined
          ? existing.idleThresholdOverrideMs
          : patch.idleThresholdOverrideMs === null
            ? null
            : assertFiniteNumberInRange(patch.idleThresholdOverrideMs, 60_000, 1_800_000, 'idleThresholdOverrideMs');

      const nextArtwork = patch.artwork === undefined ? existing.artwork : patch.artwork;
      const updated: GameRecord = {
        ...existing,
        title: patch.title === undefined ? existing.title : assertBoundedString(patch.title, 120, 'title'),
        excluded: patch.excluded ?? existing.excluded,
        idleThresholdOverrideMs: nextIdleOverride,
        notes: patch.notes === undefined ? existing.notes : patch.notes.slice(0, 4_000),
        tags: patch.tags === undefined ? [...existing.tags] : patch.tags.map((t) => t.trim()).filter((t) => t.length > 0),
        ...(nextArtwork ? { artwork: nextArtwork } : {}),
        updatedAtMs: nowMs,
      };

      this.database.games[index] = updated;
      await this.persist();
      return { ...updated, executablePaths: [...updated.executablePaths], tags: [...updated.tags] };
    });
  }

  async removeGame(gameId: string): Promise<boolean> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const prevLen = this.database.games.length;
      this.database.games = this.database.games.filter((g) => g.id !== gameId);
      if (this.database.games.length === prevLen) {
        return false;
      }
      // Cascade-delete sessions owned by the removed game to prevent orphan history rows.
      this.database.sessions = this.database.sessions.filter((s) => s.gameId !== gameId);
      await this.persist();
      return true;
    });
  }

  async saveSession(session: SessionRecord): Promise<SessionRecord> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const copy: SessionRecord = {
        ...session,
        dailyBuckets: { ...session.dailyBuckets },
      };
      const index = this.database.sessions.findIndex((s) => s.id === copy.id);
      if (index === -1) {
        this.database.sessions.push(copy);
      } else {
        this.database.sessions[index] = copy;
      }
      await this.persist();
      return { ...copy, dailyBuckets: { ...copy.dailyBuckets } };
    });
  }

  async deleteSession(sessionId: string): Promise<boolean> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const prevLen = this.database.sessions.length;
      this.database.sessions = this.database.sessions.filter((s) => s.id !== sessionId);
      if (this.database.sessions.length === prevLen) {
        return false;
      }
      await this.persist();
      return true;
    });
  }

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.ensureInitialized();
    return this.withLock(async () => {
      const current = this.database.settings;
      const next: AppSettings = {
        idleThresholdMs:
          patch.idleThresholdMs === undefined
            ? current.idleThresholdMs
            : assertFiniteNumberInRange(patch.idleThresholdMs, 60_000, 1_800_000, 'idleThresholdMs'),
        pollIntervalMs:
          patch.pollIntervalMs === undefined
            ? current.pollIntervalMs
            : assertFiniteNumberInRange(patch.pollIntervalMs, 1_000, 10_000, 'pollIntervalMs'),
        minSessionMs:
          patch.minSessionMs === undefined
            ? current.minSessionMs
            : assertFiniteNumberInRange(patch.minSessionMs, 0, 300_000, 'minSessionMs'),
        coalesceGapMs:
          patch.coalesceGapMs === undefined
            ? current.coalesceGapMs
            : assertFiniteNumberInRange(patch.coalesceGapMs, 0, 600_000, 'coalesceGapMs'),
        maxTickDeltaMs:
          patch.maxTickDeltaMs === undefined
            ? current.maxTickDeltaMs
            : assertFiniteNumberInRange(patch.maxTickDeltaMs, 5_000, 300_000, 'maxTickDeltaMs'),
        launchOnStartup: patch.launchOnStartup ?? current.launchOnStartup,
        minimizeToTray: patch.minimizeToTray ?? current.minimizeToTray,
        adapterMode: patch.adapterMode === 'demo' ? 'demo' : patch.adapterMode === 'auto' ? 'auto' : current.adapterMode,
      };
      this.database.settings = next;
      await this.persist();
      return { ...next };
    });
  }

  async exportData(format: 'json' | 'csv'): Promise<string> {
    this.ensureInitialized();
    return this.withLock(() => {
      const snapshot = cloneDatabase(this.database);
      return Promise.resolve(format === 'json' ? exportToJson(snapshot) : exportToCsv(snapshot));
    });
  }

  async clearAllData(): Promise<PlayShelfDatabase> {
    this.ensureInitialized();
    return this.withLock(async () => {
      this.database = createEmptyDatabase(this.database.settings);
      await this.persist();
      return cloneDatabase(this.database);
    });
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('JsonFileStore must be initialized via init() before use');
    }
  }

  private async persist(): Promise<void> {
    await writeFileAtomic(this.filePath, exportToJson(this.database));
  }

  private async withLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.lockChain;
    let release: (() => void) | undefined;
    this.lockChain = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release?.();
    }
  }
}
