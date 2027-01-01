import type { GameRecord, GameSource } from '../../shared/types';

/** Muted, film-stock-inspired shelf tone index for games without cached official art yet. */
export function getGameToneIndex(gameId: string): number {
  let hash = 0;
  for (let i = 0; i < gameId.length; i += 1) {
    hash = (hash * 31 + gameId.charCodeAt(i)) % 997;
  }
  return hash % 6;
}

/** Curated readable serif-room palette accents matching each tone index (WCAG AA on #12100e). */
export const ROOM_ACCENTS: readonly string[] = [
  '#d9b26f', // warm brass
  '#8eb8c8', // muted slate sky
  '#d6937e', // dusty terracotta
  '#9abca0', // soft sage
  '#c5a5cb', // vintage plum
  '#d1b99a', // warm parchment
];

export function getGameAccentColor(game: GameRecord | null): string {
  if (!game) {
    return ROOM_ACCENTS[0] ?? '#d9b26f';
  }
  const idx = getGameToneIndex(game.id);
  return ROOM_ACCENTS[idx] ?? '#d9b26f';
}

export function getGameSourceLabel(source: GameSource): string {
  switch (source) {
    case 'steam':
      return 'Steam';
    case 'gog':
      return 'GOG';
    case 'epic':
      return 'Epic';
    case 'xbox':
      return 'Xbox';
    case 'custom':
      return 'Standalone';
  }
}

export function getOfficialCoverUrl(game: GameRecord): string | null {
  return game.artwork?.assets.cover?.url ?? null;
}

export function getOfficialHeroUrl(game: GameRecord): string | null {
  return game.artwork?.assets.hero?.url ?? game.artwork?.assets.cover?.url ?? null;
}

export function getOfficialLogoUrl(game: GameRecord): string | null {
  return game.artwork?.assets.logo?.url ?? null;
}

export function getOfficialIconUrl(game: GameRecord): string | null {
  return game.artwork?.assets.icon?.url ?? game.artwork?.assets.cover?.url ?? null;
}

/** Formats duration into crisp [HH, MM, SS] zero-padded strings for the FlipClock. */
export function splitClockDigits(ms: number): [string, string, string] {
  const totalSeconds = Math.max(0, Math.floor(ms / 1_000));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0'),
  ];
}
