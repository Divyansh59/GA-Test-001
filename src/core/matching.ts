import type { GameRecord } from '../shared/types';

/** Normalizes Windows and POSIX filesystem paths for deterministic comparison. */
export function normalizePath(rawPath: string): string {
  const replaced = rawPath.trim().replaceAll('\\', '/').replace(/\/+/g, '/').toLowerCase();
  if (replaced.length <= 1 || /^[a-z]:\/$/.test(replaced)) {
    return replaced;
  }
  return replaced.endsWith('/') ? replaced.slice(0, -1) : replaced;
}

/**
 * Matches a foreground executable path to a non-excluded library game.
 *
 * Precedence:
 * 1. Exact match against normalized `game.executablePaths`.
 * 2. Longest normalized `game.installDir` prefix on a path separator boundary.
 */
export function matchForegroundGame(
  games: readonly GameRecord[],
  foregroundExePath: string | null,
): GameRecord | null {
  if (!foregroundExePath) {
    return null;
  }
  const exe = normalizePath(foregroundExePath);
  if (exe.length === 0) {
    return null;
  }

  let bestPrefixMatch: { game: GameRecord; length: number } | null = null;

  for (const game of games) {
    if (game.excluded) {
      continue;
    }
    for (const candidate of game.executablePaths) {
      if (normalizePath(candidate) === exe) {
        return game;
      }
    }
    const dir = normalizePath(game.installDir);
    if (dir.length === 0) {
      continue;
    }
    const dirPrefix = dir.endsWith('/') ? dir : `${dir}/`;
    if (exe === dir || exe.startsWith(dirPrefix)) {
      if (!bestPrefixMatch || dir.length > bestPrefixMatch.length) {
        bestPrefixMatch = { game, length: dir.length };
      }
    }
  }

  return bestPrefixMatch ? bestPrefixMatch.game : null;
}
