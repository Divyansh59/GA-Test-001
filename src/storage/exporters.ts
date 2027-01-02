import type { PlayShelfDatabase } from '../shared/types';

const CSV_HEADER = [
  'session_id',
  'game_id',
  'game_title',
  'source',
  'started_at_iso',
  'ended_at_iso',
  'active_ms',
  'idle_excluded_ms',
  'status',
].join(',');

/** Neutralizes spreadsheet formula injection on untrusted text cells before RFC-4180 quoting. */
function escapeCsvText(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/** Exports the entire PlayShelf database as formatted schema-versioned JSON (AC-14). */
export function exportToJson(database: PlayShelfDatabase): string {
  return JSON.stringify(database, null, 2);
}

/** Exports all sessions joined with game metadata as RFC-4180 CSV (AC-14). */
export function exportToCsv(database: PlayShelfDatabase): string {
  const gamesById = new Map(database.games.map((game) => [game.id, game]));
  const rows = [CSV_HEADER];

  for (const session of database.sessions) {
    const game = gamesById.get(session.gameId);
    const title = game?.title ?? 'Unknown Game';
    const source = game?.source ?? 'custom';
    const startedIso = new Date(session.startedAtMs).toISOString();
    const endedIso = session.endedAtMs === null ? '' : new Date(session.endedAtMs).toISOString();

    rows.push(
      [
        escapeCsvText(session.id),
        escapeCsvText(session.gameId),
        escapeCsvText(title),
        escapeCsvText(source),
        escapeCsvText(startedIso),
        escapeCsvText(endedIso),
        String(session.activeMs),
        String(session.idleExcludedMs),
        escapeCsvText(session.status),
      ].join(','),
    );
  }

  return `${rows.join('\n')}\n`;
}
