import type { GameSource } from './types';

/** Official visual asset slots fetched per game in Stage 1. */
export type ArtworkSlot = 'cover' | 'hero' | 'logo' | 'icon';

/** Ordered resolution origins (local launcher -> official store -> IGDB, plus manual user override). */
export type ArtworkOrigin = 'local-launcher' | 'official-store' | 'igdb' | 'manual';

export const ARTWORK_SLOTS: readonly ArtworkSlot[] = ['cover', 'hero', 'logo', 'icon'];

/** Cached official or user-supplied artwork file metadata. */
export interface ArtworkAssetEntry {
  /** Path relative to the PlayShelf artwork cache root (`<safeKey>/<slot>.<ext>`). */
  relativePath: string;
  /** Safe custom-protocol URL served by Electron (`playshelf-art://cache/<safeKey>/<slot>.<ext>`). */
  url: string;
  origin: ArtworkOrigin;
  /** Human-readable provenance (e.g., "Steam librarycache", "Steam CDN 1145350", "IGDB #1942"). */
  originDetail: string;
  mimeType: string;
  sizeBytes: number;
  updatedAtMs: number;
}

/** Explicit failure recorded whenever an asset slot could not be resolved. */
export interface ArtworkFailure {
  slot: ArtworkSlot;
  origin: ArtworkOrigin;
  reason: string;
}

/** Persisted per-game artwork metadata and manual override state. */
export interface GameArtworkRecord {
  /** Override launcher/store identifier chosen via "Fix match" (e.g., Steam AppID, GOG ID, IGDB ID). */
  overrideStoreId?: string;
  overrideSource?: GameSource | 'igdb';
  /** When true, automatic rescans preserve the user's manual match/overrides. */
  manualLocked?: boolean;
  assets: Partial<Record<ArtworkSlot, ArtworkAssetEntry>>;
  failures: ArtworkFailure[];
  lastScanAtMs: number;
}

/** One game entry in the Stage 1 artwork scan report. */
export interface ArtworkScanGameReport {
  gameId: string;
  title: string;
  source: GameSource;
  externalId: string;
  matchedStoreId: string | null;
  status: 'complete' | 'partial' | 'missing';
  found: Partial<
    Record<
      ArtworkSlot,
      {
        origin: ArtworkOrigin;
        originDetail: string;
        url: string;
        relativePath: string;
      }
    >
  >;
  failures: ArtworkFailure[];
}

/** Complete report returned by an artwork scan across the user's library. */
export interface ArtworkScanReport {
  generatedAtMs: number;
  totalGames: number;
  completeCount: number;
  partialCount: number;
  missingCount: number;
  games: ArtworkScanGameReport[];
}

/** Optional user-supplied IGDB / Twitch credentials (never embedded in the app). */
export interface IgdbCredentials {
  clientId: string;
  clientSecret: string;
}
