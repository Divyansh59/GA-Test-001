import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createEmptyDatabase,
  CURRENT_SCHEMA_VERSION,
  exportToCsv,
  exportToJson,
  JsonFileStore,
  migrateDatabase,
} from '../../src/storage';
import type { SessionRecord } from '../../src/shared/types';

let tempDir = '';

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'playshelf-storage-'));
});

afterEach(async () => {
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

describe('migrations & exporters (AC-14)', () => {
  it('migrates legacy v0 objects safely and rejects invalid/future schemas', () => {
    const migrated = migrateDatabase({
      games: [
        {
          id: 'steam:1',
          title: 'Hades',
          source: 'steam',
          installDir: 'c:/hades',
          excluded: false,
          idleThresholdOverrideMs: null,
          notes: '',
          createdAtMs: 0,
          updatedAtMs: 0,
        },
      ],
      sessions: [
        {
          id: 's1',
          gameId: 'steam:1',
          startedAtMs: 1000,
          endedAtMs: 5000,
          lastCheckpointAtMs: 5000,
          activeMs: 4000,
          idleExcludedMs: 0,
          dailyBuckets: { '2027-01-01': 4000, bad: 'nope' },
          status: 'completed',
        },
      ],
      settings: { idleThresholdMs: 120_000, pollIntervalMs: 999_999, adapterMode: 'demo' },
    });

    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.games[0]?.executablePaths).toEqual([]);
    expect(migrated.games[0]?.tags).toEqual([]);
    expect(migrated.sessions[0]?.dailyBuckets).toEqual({ '2027-01-01': 4000 });
    expect(migrated.settings.idleThresholdMs).toBe(120_000);
    expect(migrated.settings.pollIntervalMs).toBe(2_000);
    expect(migrated.settings.adapterMode).toBe('demo');

    expect(() => migrateDatabase(null)).toThrow(/JSON object/);
    expect(() => migrateDatabase({ schemaVersion: -1 })).toThrow(/schemaVersion/);
    expect(() => migrateDatabase({ schemaVersion: 99 })).toThrow(/Unsupported database/);
  });

  it('UNIT-14 (AC-14): exports valid schema JSON and formula-safe RFC-4180 CSV', () => {
    const db = createEmptyDatabase();
    db.games.push({
      id: 'custom:1',
      title: '=CMD("echo hi"), "Test"',
      source: 'custom',
      installDir: 'c:/games/test',
      executablePaths: ['c:/games/test/test.exe'],
      excluded: false,
      idleThresholdOverrideMs: null,
      notes: '',
      tags: [],
      createdAtMs: 0,
      updatedAtMs: 0,
    });
    db.sessions.push({
      id: 'sess-1',
      gameId: 'custom:1',
      startedAtMs: Date.parse('2027-01-01T10:00:00.000Z'),
      endedAtMs: Date.parse('2027-01-01T10:30:00.000Z'),
      lastCheckpointAtMs: Date.parse('2027-01-01T10:30:00.000Z'),
      activeMs: 1_800_000,
      idleExcludedMs: 60_000,
      dailyBuckets: { '2027-01-01': 1_800_000 },
      status: 'completed',
    });

    const json = JSON.parse(exportToJson(db)) as typeof db;
    expect(json.schemaVersion).toBe(1);
    expect(json.games).toHaveLength(1);

    const csv = exportToCsv(db);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(
      'session_id,game_id,game_title,source,started_at_iso,ended_at_iso,active_ms,idle_excluded_ms,status',
    );
    expect(lines[1]).toContain('"\'=CMD(""echo hi""), ""Test"""');
    expect(lines[1]).toContain('1800000,60000,completed');

    // Active session with null endedAtMs and missing game metadata
    db.sessions.push({
      id: 'sess-orphan',
      gameId: 'deleted:game',
      startedAtMs: Date.parse('2027-01-01T11:00:00.000Z'),
      endedAtMs: null,
      lastCheckpointAtMs: Date.parse('2027-01-01T11:05:00.000Z'),
      activeMs: 300_000,
      idleExcludedMs: 0,
      dailyBuckets: { '2027-01-01': 300_000 },
      status: 'active',
    });
    const csvWithOrphan = exportToCsv(db);
    expect(csvWithOrphan).toContain('sess-orphan,deleted:game,Unknown Game,custom');
    expect(csvWithOrphan).toContain(',,300000,0,active');

    // Migration with non-object settings falls back to defaults
    const defaulted = migrateDatabase({});
    expect(defaulted.settings.idleThresholdMs).toBe(300_000);
    expect(defaulted.games).toEqual([]);
  });
});

describe('JsonFileStore (AC-09, AC-13, AC-14)', () => {
  it('initializes fresh store, rejects pre-init calls, and preserves corrupt backups', async () => {
    const dbPath = path.join(tempDir, 'playshelf-data.json');
    const store = new JsonFileStore(dbPath);
    await expect(store.getState()).rejects.toThrow(/must be initialized/);

    const initResult = await store.init();
    expect(initResult.recoveredSessions).toBe(0);
    expect(initResult.database.schemaVersion).toBe(1);

    const corruptPath = path.join(tempDir, 'corrupt.json');
    await writeFile(corruptPath, '{not valid json', 'utf8');
    const corruptStore = new JsonFileStore(corruptPath);
    await expect(corruptStore.init()).rejects.toThrow(/Corrupt PlayShelf database JSON/);
    const files = await readdir(tempDir);
    expect(files.some((f) => f.startsWith('corrupt.json.corrupt-'))).toBe(true);
  });

  it('recovers unclosed active sessions on init (AC-09)', async () => {
    const dbPath = path.join(tempDir, 'recover.json');
    const raw = createEmptyDatabase();
    raw.sessions.push({
      id: 'active-crash',
      gameId: 'steam:1145350',
      startedAtMs: 1_000,
      endedAtMs: null,
      lastCheckpointAtMs: 45_000,
      activeMs: 44_000,
      idleExcludedMs: 0,
      dailyBuckets: { '2027-01-01': 44_000 },
      status: 'active',
    });
    await writeFile(dbPath, JSON.stringify(raw), 'utf8');

    const store = new JsonFileStore(dbPath);
    const { database, recoveredSessions } = await store.init();
    expect(recoveredSessions).toBe(1);
    expect(database.sessions[0]).toMatchObject({
      id: 'active-crash',
      status: 'recovered',
      endedAtMs: 45_000,
    });
    const persisted = JSON.parse(await readFile(dbPath, 'utf8')) as typeof database;
    expect(persisted.sessions[0]?.status).toBe('recovered');
  });

  it('UNIT-13 (AC-13): upserts, updates, adds custom games, persists settings, and executes destructive deletes', async () => {
    const dbPath = path.join(tempDir, 'ops.json');
    const store = new JsonFileStore(dbPath);
    await store.init();

    // Upsert discovered game and update user notes/tags/override
    await store.upsertGames(
      [
        {
          externalId: '1145350',
          source: 'steam',
          title: 'Hades II',
          installDir: 'C:\\Steam\\Hades II',
          executableHints: ['C:\\Steam\\Hades II\\Hades2.exe', ''],
        },
      ],
      100,
    );
    await store.updateGame(
      'steam:1145350',
      {
        title: 'Hades II (EA)',
        notes: 'Beat Chronos',
        tags: ['roguelike', '  '],
        idleThresholdOverrideMs: 120_000,
        excluded: false,
      },
      200,
    );
    // Clear override back to null and keep title untouched
    await store.updateGame('steam:1145350', { idleThresholdOverrideMs: null }, 250);
    // Re-scan preserves user-owned notes/tags/override and merges new exe hints
    await store.upsertGames(
      [
        {
          externalId: '1145350',
          source: 'steam',
          title: 'Hades II',
          installDir: 'C:\\Steam\\Hades II',
          executableHints: ['C:\\Steam\\Hades II\\Ship\\Hades2.exe'],
        },
      ],
      300,
    );

    const custom = await store.addCustomGame(
      {
        title: 'Celeste',
        executablePath: 'C:\\Games\\Celeste\\Celeste.exe',
        installDir: 'C:\\Games\\Celeste',
        tags: ['platformer'],
      },
      400,
    );
    // Concurrent writes serialize cleanly via withLock
    const [s1, s2] = await Promise.all([
      store.addCustomGame({ title: 'Balatro', executablePath: 'Balatro.exe' }, 410),
      store.addCustomGame({ title: 'Hollow Knight', executablePath: 'HK.exe' }, 420),
    ]);
    expect(s1.id).not.toBe(s2.id);

    const sessionA: SessionRecord = {
      id: 'sess-a',
      gameId: 'steam:1145350',
      startedAtMs: 1000,
      endedAtMs: 61_000,
      lastCheckpointAtMs: 61_000,
      activeMs: 60_000,
      idleExcludedMs: 0,
      dailyBuckets: { '2027-01-01': 60_000 },
      status: 'completed',
    };
    const sessionB: SessionRecord = { ...sessionA, id: 'sess-b', gameId: custom.id };
    await store.saveSession(sessionA);
    await store.saveSession({ ...sessionA, activeMs: 62_000 });
    await store.saveSession(sessionB);

    await store.updateSettings({
      idleThresholdMs: 180_000,
      pollIntervalMs: 3_000,
      minSessionMs: 10_000,
      coalesceGapMs: 30_000,
      maxTickDeltaMs: 60_000,
      launchOnStartup: true,
      minimizeToTray: false,
      adapterMode: 'demo',
    });
    const autoSettings = await store.updateSettings({ adapterMode: 'auto' });
    expect(autoSettings.adapterMode).toBe('auto');
    expect(autoSettings.minimizeToTray).toBe(false);

    expect(await store.exportData('json')).toContain('Beat Chronos');
    expect(await store.exportData('csv')).toContain('sess-a');

    // Missing IDs return false safely
    expect(await store.deleteSession('missing')).toBe(false);
    expect(await store.removeGame('missing')).toBe(false);
    await expect(store.updateGame('missing', { notes: 'x' }, 500)).rejects.toThrow(/Game not found/);

    // Delete single session
    expect(await store.deleteSession('sess-a')).toBe(true);
    expect((await store.getState()).sessions.map((s) => s.id)).toEqual(['sess-b']);

    // Cascade delete game + its sessions
    expect(await store.removeGame(custom.id)).toBe(true);
    expect((await store.getState()).sessions).toHaveLength(0);

    // Clear all preserves settings
    const cleared = await store.clearAllData();
    expect(cleared.games).toHaveLength(0);
    expect(cleared.sessions).toHaveLength(0);
    expect(cleared.settings.idleThresholdMs).toBe(180_000);
    expect(cleared.settings.launchOnStartup).toBe(true);
  });

  it('rejects init cleanly when target path is a directory (non-ENOENT)', async () => {
    const store = new JsonFileStore(tempDir);
    await expect(store.init()).rejects.toThrow();
  });
});
