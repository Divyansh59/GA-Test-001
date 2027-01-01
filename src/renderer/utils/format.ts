import type { GameSource } from '../../shared/types';

/** Formats milliseconds as a compact human-readable duration (e.g. "2h 14m", "42m", "<1m"). */
export function formatDurationCompact(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalMinutes = Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  if (safeMs >= 1_000) {
    return `${Math.floor(safeMs / 1_000)}s`;
  }
  return '0m';
}

/** Formats milliseconds as a live tabular clock timer (`HH:MM:SS`). */
export function formatTimerClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
}

/** Formats a relative "last played" timestamp (e.g. "Just now", "2h ago", "3d ago"). */
export function formatRelativeTime(timestampMs: number | null, nowMs: number): string {
  if (timestampMs === null) {
    return 'Never';
  }
  const diffMs = Math.max(0, nowMs - timestampMs);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) {
    return 'Just now';
  }
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 30) {
    return `${days}d ago`;
  }
  return new Date(timestampMs).toLocaleDateString();
}

export function formatSourceLabel(source: GameSource): string {
  switch (source) {
    case 'steam':
      return 'Steam';
    case 'epic':
      return 'Epic';
    case 'gog':
      return 'GOG';
    case 'xbox':
      return 'Xbox';
    case 'custom':
      return 'Standalone';
  }
}

/** Formats a timestamp as a concise local time (e.g., "09:42 PM"). */
export function formatTimeOfDay(timestampMs: number): string {
  return new Date(timestampMs).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Formats a calendar day heading for the Sessions memory journal. */
export function formatDayHeading(timestampMs: number, nowMs: number): string {
  const target = new Date(timestampMs);
  const now = new Date(nowMs);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(target, now)) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(target, yesterday)) {
    return 'Yesterday';
  }
  return target.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}
