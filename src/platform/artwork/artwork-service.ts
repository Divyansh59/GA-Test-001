import { readFile } from 'node:fs/promises';
import {
  ARTWORK_SLOTS,
  type ArtworkFailure,
  type ArtworkScanGameReport,
  type ArtworkScanReport,
  type ArtworkSlot,
  type GameArtworkRecord,
  type IgdbCredentials,
} from '../../shared/artwork-types';
import type { GameRecord, GameSource } from '../../shared/types';
import { ArtworkCache } from './artwork-cache';
import {
  extractLauncherExternalId,
  findLocalLauncherArtwork,
  type LocalArtScannerOptions,
} from './local-art-scanner';
import {
  findIgdbCandidates,
  findOfficialStoreCandidates,
  type FetchLike,
} from './store-art-providers';

export interface ArtworkServiceOptions {
  cacheRoot: string;
  fetchImpl?: FetchLike;
  readBinaryFile?: (filePath: string) => Promise<Uint8Array>;
  localScanner?: LocalArtScannerOptions;
  getIgdbCredentials?: () => IgdbCredentials | null;
}

function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) {
  return globalThis.fetch(url, init);
}

async function defaultReadBinary(filePath: string): Promise<Uint8Array> {
  const buf = await readFile(filePath);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/**
 * Orchestrates Stage 1 official game artwork resolution strictly in order:
 * 1. Local launcher files
 * 2. Official store sources (by launcher ID)
 * 3. IGDB fallback (only when user supplies credentials — zero embedded secrets)
 *
 * Never writes AI-generated images or placeholder artwork into the cache.
 */
export class ArtworkService {
  private readonly cache: ArtworkCache;
  private readonly fetchImpl: FetchLike;
  private readonly readBinary: (filePath: string) => Promise<Uint8Array>;
  private readonly localScannerOptions: LocalArtScannerOptions;
  private readonly getIgdbCredentials: () => IgdbCredentials | null;

  constructor(options: ArtworkServiceOptions) {
    this.cache = new ArtworkCache(options.cacheRoot);
    this.fetchImpl = options.fetchImpl ?? defaultFetch;
    this.readBinary = options.readBinaryFile ?? defaultReadBinary;
    this.localScannerOptions = options.localScanner ?? {};
    this.getIgdbCredentials = options.getIgdbCredentials ?? (() => null);
  }

  getCacheRoot(): string {
    return this.cache.getRoot();
  }

  async resolveGameArtwork(
    game: GameRecord,
    nowMs: number = Date.now(),
    forceRefresh = false,
  ): Promise<{ artwork: GameArtworkRecord; report: ArtworkScanGameReport }> {
    const existingAssets = game.artwork?.assets ?? {};
    const assets: GameArtworkRecord['assets'] = { ...existingAssets };
    const failures: ArtworkFailure[] = [];

    // Preserve manual slot overrides across automatic rescans.
    const lockedSlots = new Set<ArtworkSlot>();
    for (const slot of ARTWORK_SLOTS) {
      if (assets[slot]?.origin === 'manual') {
        lockedSlots.add(slot);
      } else if (!forceRefresh && assets[slot]) {
        lockedSlots.add(slot);
      }
    }

    // Tier 1: Local launcher files first (instant, offline, authentic).
    const localCandidates = await findLocalLauncherArtwork(game, this.localScannerOptions);
    for (const candidate of localCandidates) {
      if (lockedSlots.has(candidate.slot)) {
        continue;
      }
      try {
        const bytes = await this.readBinary(candidate.filePath);
        assets[candidate.slot] = await this.cache.writeAsset({
          gameId: game.id,
          slot: candidate.slot,
          bytes,
          origin: 'local-launcher',
          originDetail: candidate.originDetail,
          nowMs,
        });
        lockedSlots.add(candidate.slot);
      } catch (error) {
        failures.push({
          slot: candidate.slot,
          origin: 'local-launcher',
          reason: `${candidate.originDetail}: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    // Tier 2: Official store sources by exact launcher ID (for still-missing slots).
    const missingAfterLocal = ARTWORK_SLOTS.filter((slot) => !lockedSlots.has(slot));
    if (missingAfterLocal.length > 0) {
      const storeResult = await findOfficialStoreCandidates(game, this.fetchImpl);
      for (const msg of storeResult.errors) {
        for (const slot of missingAfterLocal) {
          failures.push({ slot, origin: 'official-store', reason: msg });
        }
      }
      for (const candidate of storeResult.candidates) {
        if (lockedSlots.has(candidate.slot)) {
          continue;
        }
        try {
          const res = await this.fetchImpl(candidate.url, { signal: AbortSignal.timeout(8_000) });
          if (!res.ok) {
            failures.push({
              slot: candidate.slot,
              origin: 'official-store',
              reason: `${candidate.originDetail}: HTTP ${res.status}`,
            });
            continue;
          }
          const bytes = new Uint8Array(await res.arrayBuffer());
          assets[candidate.slot] = await this.cache.writeAsset({
            gameId: game.id,
            slot: candidate.slot,
            bytes,
            origin: 'official-store',
            originDetail: candidate.originDetail,
            nowMs,
          });
          lockedSlots.add(candidate.slot);
        } catch (error) {
          failures.push({
            slot: candidate.slot,
            origin: 'official-store',
            reason: `${candidate.originDetail}: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }
    }

    // Tier 3: Optional IGDB fallback (only when user supplies credentials).
    const missingAfterStore = ARTWORK_SLOTS.filter((slot) => !lockedSlots.has(slot));
    if (missingAfterStore.length > 0) {
      const creds = this.getIgdbCredentials();
      const igdbResult = await findIgdbCandidates(game, creds, this.fetchImpl);
      if (igdbResult.error && missingAfterStore.some((s) => s === 'cover' || s === 'hero')) {
        for (const slot of missingAfterStore) {
          if (slot === 'cover' || slot === 'hero') {
            failures.push({ slot, origin: 'igdb', reason: igdbResult.error });
          }
        }
      }
      for (const candidate of igdbResult.candidates) {
        if (lockedSlots.has(candidate.slot)) {
          continue;
        }
        try {
          const res = await this.fetchImpl(candidate.url, { signal: AbortSignal.timeout(8_000) });
          if (!res.ok) {
            failures.push({
              slot: candidate.slot,
              origin: 'igdb',
              reason: `${candidate.originDetail}: HTTP ${res.status}`,
            });
            continue;
          }
          const bytes = new Uint8Array(await res.arrayBuffer());
          assets[candidate.slot] = await this.cache.writeAsset({
            gameId: game.id,
            slot: candidate.slot,
            bytes,
            origin: 'igdb',
            originDetail: candidate.originDetail,
            nowMs,
          });
          lockedSlots.add(candidate.slot);
        } catch (error) {
          failures.push({
            slot: candidate.slot,
            origin: 'igdb',
            reason: `${candidate.originDetail}: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }
    }

    // Filter out failures for slots that ultimately succeeded via a later fallback or candidate.
    const unresolvedFailures = failures.filter((failure) => !assets[failure.slot]);
    const artwork: GameArtworkRecord = {
      ...(game.artwork?.overrideStoreId ? { overrideStoreId: game.artwork.overrideStoreId } : {}),
      ...(game.artwork?.overrideSource ? { overrideSource: game.artwork.overrideSource } : {}),
      ...(game.artwork?.manualLocked ? { manualLocked: true } : {}),
      assets,
      failures: unresolvedFailures,
      lastScanAtMs: nowMs,
    };

    const found: ArtworkScanGameReport['found'] = {};
    let foundCount = 0;
    for (const slot of ARTWORK_SLOTS) {
      const entry = assets[slot];
      if (entry) {
        foundCount += 1;
        found[slot] = {
          origin: entry.origin,
          originDetail: entry.originDetail,
          url: entry.url,
          relativePath: entry.relativePath,
        };
      }
    }

    const status: ArtworkScanGameReport['status'] =
      foundCount === ARTWORK_SLOTS.length
        ? 'complete'
        : foundCount > 0
          ? 'partial'
          : 'missing';

    const report: ArtworkScanGameReport = {
      gameId: game.id,
      title: game.title,
      source: game.source,
      externalId: extractLauncherExternalId(game),
      matchedStoreId: game.artwork?.overrideStoreId ?? extractLauncherExternalId(game),
      status,
      found,
      failures: unresolvedFailures,
    };

    return { artwork, report };
  }

  /** Scans all provided games and returns a complete summary report. */
  async scanLibraryArtwork(
    games: readonly GameRecord[],
    nowMs: number = Date.now(),
    forceRefresh = false,
  ): Promise<{ updates: Array<{ gameId: string; artwork: GameArtworkRecord }>; report: ArtworkScanReport }> {
    const updates: Array<{ gameId: string; artwork: GameArtworkRecord }> = [];
    const gameReports: ArtworkScanGameReport[] = [];
    let completeCount = 0;
    let partialCount = 0;
    let missingCount = 0;

    for (const game of games) {
      const { artwork, report } = await this.resolveGameArtwork(game, nowMs, forceRefresh);
      updates.push({ gameId: game.id, artwork });
      gameReports.push(report);
      if (report.status === 'complete') {
        completeCount += 1;
      } else if (report.status === 'partial') {
        partialCount += 1;
      } else {
        missingCount += 1;
      }
    }

    return {
      updates,
      report: {
        generatedAtMs: nowMs,
        totalGames: games.length,
        completeCount,
        partialCount,
        missingCount,
        games: gameReports,
      },
    };
  }

  /** Manually sets an override store/IGDB ID ("Fix match") and re-fetches official assets. */
  async setManualMatch(
    game: GameRecord,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
    nowMs: number = Date.now(),
  ): Promise<{ artwork: GameArtworkRecord; report: ArtworkScanGameReport }> {
    const nextGame: GameRecord = {
      ...game,
      artwork: {
        overrideSource,
        overrideStoreId: overrideStoreId.trim(),
        manualLocked: true,
        assets: {},
        failures: [],
        lastScanAtMs: nowMs,
      },
    };
    await this.cache.clearGame(game.id);
    return this.resolveGameArtwork(nextGame, nowMs, true);
  }

  /** Overrides a single artwork slot using a validated local image file chosen by the user. */
  async overrideSlotFromFile(
    game: GameRecord,
    slot: ArtworkSlot,
    filePath: string,
    nowMs: number = Date.now(),
  ): Promise<GameArtworkRecord> {
    const bytes = await this.readBinary(filePath);
    const entry = await this.cache.writeAsset({
      gameId: game.id,
      slot,
      bytes,
      origin: 'manual',
      originDetail: `Manual file override (${slot})`,
      nowMs,
    });
    const prevAssets = game.artwork?.assets ?? {};
    const prevFailures = (game.artwork?.failures ?? []).filter((f) => f.slot !== slot);
    return {
      ...(game.artwork?.overrideStoreId ? { overrideStoreId: game.artwork.overrideStoreId } : {}),
      ...(game.artwork?.overrideSource ? { overrideSource: game.artwork.overrideSource } : {}),
      manualLocked: true,
      assets: { ...prevAssets, [slot]: entry },
      failures: prevFailures,
      lastScanAtMs: nowMs,
    };
  }

  async clearGameArtwork(gameId: string): Promise<void> {
    await this.cache.clearGame(gameId);
  }
}
