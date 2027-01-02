import { addActiveTimeToBuckets, DEFAULT_SETTINGS, getLocalUtcOffsetMinutes } from '../../core';
import { DEMO_DISCOVERED_GAMES } from '../../platform/demo/demo-games';
import type { GameRecord, PlayShelfDatabase, SessionRecord } from '../../shared/types';

const MS_MIN = 60_000;
const MS_DAY = 86_400_000;

/** Builds a realistic, deterministic 14-day demo database for browser previews and E2E tests. */
export function buildDemoSeedDatabase(nowMs: number): PlayShelfDatabase {
  const offset = getLocalUtcOffsetMinutes(nowMs);
  const games: GameRecord[] = DEMO_DISCOVERED_GAMES.map((discovered, idx) => ({
    id: `${discovered.source}:${discovered.externalId}`,
    title: discovered.title,
    source: discovered.source,
    installDir: discovered.installDir,
    executablePaths: [...discovered.executableHints],
    excluded: false,
    idleThresholdOverrideMs: null,
    notes: idx === 0 ? 'Focus on Olympus surface runs this week.' : '',
    tags: idx === 0 ? ['roguelike', 'action'] : idx === 1 ? ['deckbuilder'] : [],
    createdAtMs: nowMs - 14 * MS_DAY,
    updatedAtMs: nowMs - idx * MS_DAY,
  }));

  const specs: Array<{ gameIdx: number; daysAgo: number; activeMin: number; idleMin: number }> = [
    { gameIdx: 0, daysAgo: 0, activeMin: 54, idleMin: 6 },
    { gameIdx: 1, daysAgo: 0, activeMin: 28, idleMin: 3 },
    { gameIdx: 0, daysAgo: 1, activeMin: 82, idleMin: 9 },
    { gameIdx: 3, daysAgo: 1, activeMin: 64, idleMin: 12 },
    { gameIdx: 2, daysAgo: 2, activeMin: 46, idleMin: 4 },
    { gameIdx: 1, daysAgo: 3, activeMin: 71, idleMin: 5 },
    { gameIdx: 4, daysAgo: 4, activeMin: 39, idleMin: 2 },
    { gameIdx: 0, daysAgo: 5, activeMin: 95, idleMin: 11 },
    { gameIdx: 5, daysAgo: 6, activeMin: 52, idleMin: 7 },
    { gameIdx: 3, daysAgo: 8, activeMin: 110, idleMin: 14 },
    { gameIdx: 2, daysAgo: 10, activeMin: 63, idleMin: 5 },
  ];

  const sessions: SessionRecord[] = specs.map((spec, index) => {
    const game = games[spec.gameIdx];
    const gameId = game ? game.id : 'steam:1145350';
    const activeMs = spec.activeMin * MS_MIN;
    const idleExcludedMs = spec.idleMin * MS_MIN;
    const endMs = nowMs - spec.daysAgo * MS_DAY - (index + 1) * 18 * MS_MIN;
    const startMs = endMs - activeMs - idleExcludedMs;
    const dailyBuckets = addActiveTimeToBuckets({}, startMs, startMs + activeMs, offset);
    return {
      id: `demo_sess_${index + 1}`,
      gameId,
      startedAtMs: startMs,
      endedAtMs: endMs,
      lastCheckpointAtMs: endMs,
      activeMs,
      idleExcludedMs,
      dailyBuckets,
      status: 'completed',
    };
  });

  return {
    schemaVersion: 1,
    games,
    sessions,
    settings: { ...DEFAULT_SETTINGS, adapterMode: 'demo' },
  };
}
