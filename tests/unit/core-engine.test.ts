import { describe, expect, it, vi } from 'vitest';
import {
  addActiveTimeToBuckets,
  computePlaytimeSummary,
  DEFAULT_SETTINGS,
  EventBus,
  formatDateKey,
  matchForegroundGame,
  normalizePath,
  PluginRegistry,
  recoverUnclosedSessions,
  TrackerEngine,
} from '../../src/core';
import type { AppSettings, GameRecord, SessionRecord, TrackerSnapshot } from '../../src/shared/types';

const HADES_EXE = 'C:\\Steam\\steamapps\\common\\Hades II\\Hades2.exe';
const DOOM_EXE = 'C:\\Games\\Doom\\Doom.exe';

const baseGames: GameRecord[] = [
  {
    id: 'steam:1145350',
    title: 'Hades II',
    source: 'steam',
    installDir: 'C:\\Steam\\steamapps\\common\\Hades II',
    executablePaths: [HADES_EXE],
    excluded: false,
    idleThresholdOverrideMs: null,
    notes: '',
    tags: [],
    createdAtMs: 0,
    updatedAtMs: 0,
  },
  {
    id: 'custom:doom',
    title: 'Doom',
    source: 'custom',
    installDir: 'C:\\Games\\Doom',
    executablePaths: [],
    excluded: false,
    idleThresholdOverrideMs: 10_000,
    notes: '',
    tags: [],
    createdAtMs: 0,
    updatedAtMs: 0,
  },
  {
    id: 'custom:doom2',
    title: 'Doom II',
    source: 'custom',
    installDir: 'C:\\Games\\Doom2',
    executablePaths: [],
    excluded: false,
    idleThresholdOverrideMs: null,
    notes: '',
    tags: [],
    createdAtMs: 0,
    updatedAtMs: 0,
  },
  {
    id: 'custom:excluded',
    title: 'Excluded Launcher',
    source: 'custom',
    installDir: 'C:\\Games\\Launcher',
    executablePaths: ['C:\\Games\\Launcher\\launcher.exe'],
    excluded: true,
    idleThresholdOverrideMs: null,
    notes: '',
    tags: [],
    createdAtMs: 0,
    updatedAtMs: 0,
  },
];

const testSettings: AppSettings = {
  ...DEFAULT_SETTINGS,
  idleThresholdMs: 30_000,
  minSessionMs: 10_000,
  coalesceGapMs: 20_000,
  maxTickDeltaMs: 30_000,
};

function snap(overrides: Partial<TrackerSnapshot> & { timestampMs: number }): TrackerSnapshot {
  return {
    foregroundExePath: HADES_EXE,
    foregroundProcessName: 'Hades2.exe',
    foregroundWindowTitle: 'Hades II',
    idleDurationMs: 0,
    isTrackingPaused: false,
    ...overrides,
  };
}

function makeEngine(options?: {
  games?: readonly GameRecord[];
  settings?: AppSettings;
  utcOffsetMinutes?: (ts: number) => number;
  checkpointIntervalMs?: number;
}) {
  let seq = 0;
  return new TrackerEngine({
    games: options?.games ?? baseGames,
    settings: options?.settings ?? testSettings,
    utcOffsetMinutes: options?.utcOffsetMinutes ?? (() => 0),
    checkpointIntervalMs: options?.checkpointIntervalMs ?? 30_000,
    createId: () => `sess_${++seq}`,
  });
}

describe('matching & path normalization', () => {
  it('normalizes Windows and POSIX paths cleanly', () => {
    expect(normalizePath('  C:\\Steam\\\\Hades\\  ')).toBe('c:/steam/hades');
    expect(normalizePath('C:\\')).toBe('c:/');
    expect(normalizePath('/')).toBe('/');
  });

  it('matches exact exe, enforces separator boundary, respects longest prefix and excluded flag', () => {
    expect(matchForegroundGame(baseGames, 'c:/steam/steamapps/common/hades ii/hades2.exe')?.id).toBe(
      'steam:1145350',
    );
    expect(matchForegroundGame(baseGames, 'C:\\Games\\Doom2\\doom2.exe')?.id).toBe('custom:doom2');
    expect(matchForegroundGame(baseGames, DOOM_EXE)?.id).toBe('custom:doom');
    expect(matchForegroundGame(baseGames, 'C:\\Games\\Launcher\\launcher.exe')).toBeNull();
    expect(matchForegroundGame(baseGames, null)).toBeNull();
    expect(matchForegroundGame(baseGames, '   ')).toBeNull();
    expect(
      matchForegroundGame(
        [
          {
            id: 'empty:dir',
            title: 'No Dir',
            source: 'custom',
            installDir: '   ',
            executablePaths: [],
            excluded: false,
            idleThresholdOverrideMs: null,
            notes: '',
            tags: [],
            createdAtMs: 0,
            updatedAtMs: 0,
          },
        ],
        DOOM_EXE,
      ),
    ).toBeNull();
  });
});

describe('time buckets & summary aggregations', () => {
  it('UNIT-08 (AC-08): splits midnight-spanning session accurately including IST (+05:30)', () => {
    // 2027-01-01 23:50 IST = 2027-01-01T18:20:00Z
    const startMs = Date.parse('2027-01-01T18:20:00Z');
    const endMs = Date.parse('2027-01-01T18:50:00Z');
    const buckets = addActiveTimeToBuckets({}, startMs, endMs, 330);

    expect(buckets).toEqual({
      '2027-01-01': 10 * 60_000,
      '2027-01-02': 20 * 60_000,
    });
    expect(addActiveTimeToBuckets(buckets, endMs, startMs, 330)).toEqual(buckets);
    expect(formatDateKey(endMs, 330)).toBe('2027-01-02');
    expect(typeof computePlaytimeSummary([], endMs).activeTodayMs).toBe('number');
  });

  it('computes Today and 7-day rolling summaries', () => {
    const nowMs = Date.parse('2027-01-08T12:00:00Z');
    const sessions: SessionRecord[] = [
      {
        id: 's1',
        gameId: 'g1',
        startedAtMs: nowMs - 10_000,
        endedAtMs: nowMs,
        lastCheckpointAtMs: nowMs,
        activeMs: 5_000,
        idleExcludedMs: 0,
        dailyBuckets: { '2027-01-08': 5_000, '2027-01-03': 7_000, '2026-12-30': 99_000 },
        status: 'completed',
      },
    ];
    expect(computePlaytimeSummary(sessions, nowMs, 0)).toEqual({
      activeTodayMs: 5_000,
      activeWeekMs: 12_000,
      sessionsToday: 1,
    });
  });
});

describe('EventBus & PluginRegistry', () => {
  it('supports subscribe, unsubscribe during emit, and clear', () => {
    const bus = new EventBus();
    const calls: string[] = [];
    const offA = bus.on('library:updated', () => {
      calls.push('a');
      offA();
    });
    bus.on('library:updated', () => {
      calls.push('b');
    });

    bus.emit('library:updated', { gameCount: 2 });
    bus.emit('library:updated', { gameCount: 3 });
    expect(calls).toEqual(['a', 'b', 'b']);

    bus.clear();
    bus.emit('library:updated', { gameCount: 4 });
    expect(calls).toEqual(['a', 'b', 'b']);
  });

  it('registers, rejects duplicate IDs, unregisters, and disposes plugins cleanly', () => {
    const bus = new EventBus();
    const registry = new PluginRegistry({ events: bus });
    const setup = vi.fn();
    const teardown = vi.fn();

    registry.register({ id: 'goals', name: 'Goals', version: '1.0.0', setup, teardown });
    expect(setup).toHaveBeenCalledTimes(1);
    expect(registry.list()).toHaveLength(1);
    expect(() => {
      registry.register({ id: 'goals', name: 'Dup', version: '1.0.0', setup });
    }).toThrow(/already registered/);

    expect(registry.unregister('missing')).toBe(false);
    expect(registry.unregister('goals')).toBe(true);
    expect(teardown).toHaveBeenCalledTimes(1);

    registry.register({ id: 'streaks', name: 'Streaks', version: '1.0.0', setup, teardown });
    registry.disposeAll();
    expect(registry.list()).toHaveLength(0);
    expect(teardown).toHaveBeenCalledTimes(2);
  });
});

describe('TrackerEngine state machine (AC-02 through AC-09)', () => {
  it('UNIT-01 (AC-02): starts active session and accumulates tick deltas', () => {
    const engine = makeEngine({ checkpointIntervalMs: 4_000 });
    const checkpoints: number[] = [];
    engine.events.on('session:checkpoint', ({ session }) => {
      checkpoints.push(session.activeMs);
    });

    expect(engine.tick(snap({ timestampMs: 0 })).state).toBe('active');
    expect(engine.tick(snap({ timestampMs: 2_000, idleDurationMs: 1_000 })).activeSession?.activeMs).toBe(2_000);
    expect(engine.tick(snap({ timestampMs: 4_000, idleDurationMs: 500 })).activeSession?.activeMs).toBe(4_000);
    expect(checkpoints).toEqual([4_000]);
  });

  it('UNIT-02 & UNIT-03 (AC-03, AC-04): pauses on idle, excludes idle time, resumes same session', () => {
    const engine = makeEngine();
    const started = engine.tick(snap({ timestampMs: 0 })).activeSession;
    expect(started?.id).toBe('sess_1');

    engine.tick(snap({ timestampMs: 10_000, idleDurationMs: 5_000 }));
    const idleStatus = engine.tick(snap({ timestampMs: 15_000, idleDurationMs: 30_000 }));
    expect(idleStatus.state).toBe('idle-paused');
    expect(idleStatus.activeSession?.activeMs).toBe(10_000);
    expect(idleStatus.activeSession?.idleExcludedMs).toBe(5_000);

    const stillIdle = engine.tick(snap({ timestampMs: 20_000, idleDurationMs: 35_000 }));
    expect(stillIdle.activeSession?.activeMs).toBe(10_000);
    expect(stillIdle.activeSession?.idleExcludedMs).toBe(10_000);

    const resumed = engine.tick(snap({ timestampMs: 25_000, idleDurationMs: 0 }));
    expect(resumed.state).toBe('active');
    expect(resumed.activeSession?.id).toBe('sess_1');
    expect(resumed.activeSession?.activeMs).toBe(10_000);

    const afterResume = engine.tick(snap({ timestampMs: 30_000, idleDurationMs: 0 }));
    expect(afterResume.activeSession?.activeMs).toBe(15_000);
  });

  it('respects per-game idle threshold override and skips starting while already idle', () => {
    const engine = makeEngine();
    expect(engine.tick(snap({ timestampMs: 0, foregroundExePath: DOOM_EXE, idleDurationMs: 12_000 })).state).toBe(
      'stopped',
    );
    expect(engine.tick(snap({ timestampMs: 2_000, foregroundExePath: DOOM_EXE, idleDurationMs: 0 })).state).toBe(
      'active',
    );
    // Doom override is 10s (global is 30s)
    expect(engine.tick(snap({ timestampMs: 5_000, foregroundExePath: DOOM_EXE, idleDurationMs: 10_000 })).state).toBe(
      'idle-paused',
    );
  });

  it('UNIT-04 & UNIT-05 (AC-05): coalesces short alt-tabs and closes after grace window', () => {
    const engine = makeEngine();
    const ended: SessionRecord[] = [];
    engine.events.on('session:ended', ({ session }) => ended.push(session));

    engine.tick(snap({ timestampMs: 0 }));
    engine.tick(snap({ timestampMs: 12_000 }));

    // Alt-tab away for 10s (< 20s coalesceGapMs)
    expect(engine.tick(snap({ timestampMs: 14_000, foregroundExePath: 'C:\\Windows\\explorer.exe' })).state).toBe(
      'focus-lost-grace',
    );
    const back = engine.tick(snap({ timestampMs: 24_000 }));
    expect(back.state).toBe('active');
    expect(back.activeSession?.id).toBe('sess_1');
    expect(back.activeSession?.activeMs).toBe(12_000);

    // Alt-tab away for 20s (>= coalesceGapMs)
    engine.tick(snap({ timestampMs: 26_000, foregroundExePath: null }));
    const closed = engine.tick(snap({ timestampMs: 46_000, foregroundExePath: null }));
    expect(closed.state).toBe('stopped');
    expect(ended).toHaveLength(1);
    expect(ended[0]?.status).toBe('completed');
    expect(ended[0]?.endedAtMs).toBe(26_000);
  });

  it('UNIT-06 (AC-06): ignores sleep/hibernate gaps and backwards clock skew', () => {
    const engine = makeEngine();
    const ended: SessionRecord[] = [];
    engine.events.on('session:ended', ({ session }) => ended.push(session));

    engine.tick(snap({ timestampMs: 0 }));
    engine.tick(snap({ timestampMs: 12_000 }));
    // Backwards clock skew ignored
    expect(engine.tick(snap({ timestampMs: 10_000 })).activeSession?.activeMs).toBe(12_000);
    // 8 hour sleep gap (> maxTickDeltaMs 30s)
    const afterWake = engine.tick(snap({ timestampMs: 10_000 + 8 * 3_600_000, foregroundExePath: null }));
    expect(afterWake.state).toBe('stopped');
    expect(ended[0]?.activeMs).toBe(12_000);
    expect(ended[0]?.endedAtMs).toBe(10_000);
  });

  it('UNIT-07 (AC-07): discards sessions shorter than minSessionMs on close', () => {
    const engine = makeEngine();
    const discarded: string[] = [];
    engine.events.on('session:discarded', ({ sessionId }) => discarded.push(sessionId));

    engine.tick(snap({ timestampMs: 0 }));
    engine.tick(snap({ timestampMs: 5_000 }));
    expect(engine.flush(5_000)).toBeNull();
    expect(discarded).toEqual(['sess_1']);
  });

  it('handles manual pause/resume, direct game switching, and game removal via setGames', () => {
    const engine = makeEngine();
    const ended: SessionRecord[] = [];
    engine.events.on('session:ended', ({ session }) => ended.push(session));

    engine.tick(snap({ timestampMs: 0 }));
    engine.tick(snap({ timestampMs: 12_000 }));
    expect(engine.tick(snap({ timestampMs: 14_000, isTrackingPaused: true })).state).toBe('manual-paused');
    expect(engine.tick(snap({ timestampMs: 20_000, isTrackingPaused: true })).activeSession?.activeMs).toBe(12_000);
    expect(engine.tick(snap({ timestampMs: 22_000, isTrackingPaused: false })).state).toBe('active');

    // Direct switch to Doom ends Hades session and starts Doom
    const switched = engine.tick(snap({ timestampMs: 24_000, foregroundExePath: DOOM_EXE }));
    expect(switched.activeGame?.id).toBe('custom:doom');
    expect(ended).toHaveLength(1);
    expect(ended[0]?.gameId).toBe('steam:1145350');

    // Removing settings/games gracefully stops tracking on next tick
    engine.setSettings({ ...testSettings, minSessionMs: 0 });
    engine.setGames([]);
    expect(engine.tick(snap({ timestampMs: 26_000, foregroundExePath: DOOM_EXE })).state).toBe('focus-lost-grace');
  });

  it('UNIT-09 (AC-09): recovers unclosed active sessions at lastCheckpointAtMs', () => {
    const input: SessionRecord[] = [
      {
        id: 'crash-1',
        gameId: 'steam:1145350',
        startedAtMs: 1_000,
        endedAtMs: null,
        lastCheckpointAtMs: 61_000,
        activeMs: 60_000,
        idleExcludedMs: 0,
        dailyBuckets: { '2027-01-01': 60_000 },
        status: 'active',
      },
      {
        id: 'done-1',
        gameId: 'custom:doom',
        startedAtMs: 100,
        endedAtMs: 20_100,
        lastCheckpointAtMs: 20_100,
        activeMs: 20_000,
        idleExcludedMs: 0,
        dailyBuckets: { '2027-01-01': 20_000 },
        status: 'completed',
      },
    ];

    const result = recoverUnclosedSessions(input);
    expect(result.recoveredCount).toBe(1);
    expect(result.sessions[0]).toMatchObject({
      id: 'crash-1',
      status: 'recovered',
      endedAtMs: 61_000,
    });
    expect(result.sessions[1]).toMatchObject({
      id: 'done-1',
      status: 'completed',
      endedAtMs: 20_100,
    });
  });

  it('covers idle->pause/focus-loss/switch, grace->idle/pause/switch, manual-pause->idle/stop, default ID, and empty flush', () => {
    const defaultEngine = new TrackerEngine({ games: baseGames, settings: testSettings });
    expect(defaultEngine.flush(0)).toBeNull();
    expect(defaultEngine.tick(snap({ timestampMs: 0 })).activeSession?.id).toMatch(/^sess_/);

    // idle-paused -> manual-paused -> idle-paused -> focus-lost-grace -> game switch
    const e1 = makeEngine();
    e1.tick(snap({ timestampMs: 0 }));
    e1.tick(snap({ timestampMs: 12_000 }));
    expect(e1.tick(snap({ timestampMs: 14_000, idleDurationMs: 30_000 })).state).toBe('idle-paused');
    expect(e1.tick(snap({ timestampMs: 16_000, idleDurationMs: 30_000, isTrackingPaused: true })).state).toBe(
      'manual-paused',
    );
    expect(e1.tick(snap({ timestampMs: 18_000, idleDurationMs: 30_000, isTrackingPaused: false })).state).toBe(
      'idle-paused',
    );
    expect(e1.tick(snap({ timestampMs: 20_000, foregroundExePath: null })).state).toBe('focus-lost-grace');
    expect(e1.tick(snap({ timestampMs: 22_000, idleDurationMs: 30_000 })).state).toBe('idle-paused');
    expect(e1.tick(snap({ timestampMs: 24_000, foregroundExePath: DOOM_EXE })).activeGame?.id).toBe('custom:doom');

    // focus-lost-grace -> manual-paused on return, then stop when unpausing on non-game window
    const e2 = makeEngine();
    e2.tick(snap({ timestampMs: 0 }));
    e2.tick(snap({ timestampMs: 12_000 }));
    expect(e2.tick(snap({ timestampMs: 14_000, foregroundExePath: null })).state).toBe('focus-lost-grace');
    expect(e2.tick(snap({ timestampMs: 16_000, isTrackingPaused: true })).state).toBe('manual-paused');
    expect(e2.tick(snap({ timestampMs: 18_000, foregroundExePath: null, isTrackingPaused: false })).state).toBe(
      'stopped',
    );

    // focus-lost-grace -> direct switch to different game
    const e3 = makeEngine();
    e3.tick(snap({ timestampMs: 0 }));
    e3.tick(snap({ timestampMs: 12_000 }));
    e3.tick(snap({ timestampMs: 14_000, foregroundExePath: null }));
    expect(e3.tick(snap({ timestampMs: 16_000, foregroundExePath: DOOM_EXE })).activeGame?.id).toBe('custom:doom');
  });
});
