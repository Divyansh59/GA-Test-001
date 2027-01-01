import type { SessionRecord } from '../shared/types';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** Returns the system's current UTC offset in minutes (positive east of UTC, e.g. IST = +330). */
export function getLocalUtcOffsetMinutes(timestampMs: number): number {
  return -new Date(timestampMs).getTimezoneOffset();
}

/** Formats a UTC timestamp into a calendar date key (`YYYY-MM-DD`) in the given UTC offset. */
export function formatDateKey(timestampMs: number, utcOffsetMinutes: number): string {
  const shifted = new Date(timestampMs + utcOffsetMinutes * MS_PER_MINUTE);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Splits active playtime in `[startMs, endMs)` accurately across calendar day boundaries.
 * Returns a new record without mutating the input map.
 */
export function addActiveTimeToBuckets(
  buckets: Readonly<Record<string, number>>,
  startMs: number,
  endMs: number,
  utcOffsetMinutes: number,
): Record<string, number> {
  if (endMs <= startMs) {
    return { ...buckets };
  }

  const next: Record<string, number> = { ...buckets };
  const offsetMs = utcOffsetMinutes * MS_PER_MINUTE;
  let cursor = startMs;

  while (cursor < endMs) {
    const shifted = cursor + offsetMs;
    const dayStartShifted = Math.floor(shifted / MS_PER_DAY) * MS_PER_DAY;
    const nextMidnightMs = dayStartShifted + MS_PER_DAY - offsetMs;
    const segmentEnd = Math.min(endMs, nextMidnightMs);
    const duration = segmentEnd - cursor;

    const key = formatDateKey(cursor, utcOffsetMinutes);
    next[key] = (next[key] ?? 0) + duration;
    cursor = segmentEnd;
  }

  return next;
}

export interface PlaytimeSummary {
  activeTodayMs: number;
  activeWeekMs: number;
  sessionsToday: number;
}

/** Aggregates Today and 7-day rolling active playtime metrics from persisted sessions. */
export function computePlaytimeSummary(
  sessions: readonly SessionRecord[],
  nowMs: number,
  utcOffsetMinutes: number = getLocalUtcOffsetMinutes(nowMs),
): PlaytimeSummary {
  const todayKey = formatDateKey(nowMs, utcOffsetMinutes);
  const weekKeys = new Set<string>();
  for (let offset = 0; offset < 7; offset += 1) {
    weekKeys.add(formatDateKey(nowMs - offset * MS_PER_DAY, utcOffsetMinutes));
  }

  let activeTodayMs = 0;
  let activeWeekMs = 0;
  let sessionsToday = 0;

  for (const session of sessions) {
    const todayBucket = session.dailyBuckets[todayKey] ?? 0;
    if (todayBucket > 0) {
      activeTodayMs += todayBucket;
      sessionsToday += 1;
    }
    for (const [dateKey, ms] of Object.entries(session.dailyBuckets)) {
      if (weekKeys.has(dateKey)) {
        activeWeekMs += ms;
      }
    }
  }

  return { activeTodayMs, activeWeekMs, sessionsToday };
}
