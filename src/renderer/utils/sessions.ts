import type { SessionRecord } from '../../shared/types';

/**
 * Combines persisted sessions with the live in-memory active session, deduplicating by `id`
 * so checkpointed sessions are never double-counted in totals or charts.
 */
export function mergeSessions(
  saved: readonly SessionRecord[],
  active: SessionRecord | null,
): SessionRecord[] {
  if (!active) {
    return [...saved];
  }
  const hasActive = saved.some((s) => s.id === active.id);
  if (!hasActive) {
    return [active, ...saved];
  }
  return saved.map((s) => (s.id === active.id ? active : s));
}

export interface GameAggregate {
  activeMs: number;
  idleExcludedMs: number;
  sessionCount: number;
  longestSessionMs: number;
  lastPlayedMs: number | null;
}

/** Aggregates active playtime, idle excluded, counts, and recency per game ID. */
export function aggregateByGame(sessions: readonly SessionRecord[]): Map<string, GameAggregate> {
  const map = new Map<string, GameAggregate>();
  for (const session of sessions) {
    const prev = map.get(session.gameId) ?? {
      activeMs: 0,
      idleExcludedMs: 0,
      sessionCount: 0,
      longestSessionMs: 0,
      lastPlayedMs: null,
    };
    const endMs = session.endedAtMs ?? session.lastCheckpointAtMs;
    map.set(session.gameId, {
      activeMs: prev.activeMs + session.activeMs,
      idleExcludedMs: prev.idleExcludedMs + session.idleExcludedMs,
      sessionCount: prev.sessionCount + 1,
      longestSessionMs: Math.max(prev.longestSessionMs, session.activeMs),
      lastPlayedMs: prev.lastPlayedMs === null ? endMs : Math.max(prev.lastPlayedMs, endMs),
    });
  }
  return map;
}
