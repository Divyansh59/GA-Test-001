import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ArtworkAssetEntry, ArtworkOrigin, ArtworkSlot } from '../../shared/artwork-types';
import {
  buildArtworkUrl,
  detectImageFormat,
  MAX_ARTWORK_BYTES,
  sanitizeCacheKey,
} from './image-validation';

/**
 * Atomic local disk cache for official or user-supplied game artwork.
 * Never writes placeholders, SVG markup, HTML error pages, or files over MAX_ARTWORK_BYTES.
 */
export class ArtworkCache {
  constructor(private readonly cacheRoot: string) {}

  getRoot(): string {
    return this.cacheRoot;
  }

  /**
   * Validates magic bytes & size limit, removes any stale extension for the slot,
   * and atomically writes the file (`write .tmp -> rename`).
   */
  async writeAsset(params: {
    gameId: string;
    slot: ArtworkSlot;
    bytes: Uint8Array;
    origin: ArtworkOrigin;
    originDetail: string;
    nowMs: number;
  }): Promise<ArtworkAssetEntry> {
    if (params.bytes.byteLength > MAX_ARTWORK_BYTES) {
      throw new Error(`Artwork exceeds ${MAX_ARTWORK_BYTES} byte limit (${params.bytes.byteLength} bytes)`);
    }
    const detected = detectImageFormat(params.bytes);
    if (!detected) {
      throw new Error('Rejected invalid or unsupported image data (expected PNG, JPEG, WebP, or ICO)');
    }

    const key = sanitizeCacheKey(params.gameId);
    const gameDir = path.join(this.cacheRoot, key);
    await mkdir(gameDir, { recursive: true });

    // Remove older format files for the same slot (e.g. cover.jpg when replacing with cover.png).
    try {
      const existing = await readdir(gameDir);
      for (const file of existing) {
        if (file.startsWith(`${params.slot}.`) && file !== `${params.slot}${detected.ext}`) {
          await rm(path.join(gameDir, file), { force: true });
        }
      }
    } catch {
      // Directory was just created; ignore.
    }

    const fileName = `${params.slot}${detected.ext}`;
    const finalPath = path.join(gameDir, fileName);
    const tempPath = `${finalPath}.tmp`;

    await writeFile(tempPath, params.bytes);
    await rename(tempPath, finalPath);

    const relativePath = `${key}/${fileName}`;
    return {
      relativePath,
      url: buildArtworkUrl(relativePath),
      origin: params.origin,
      originDetail: params.originDetail,
      mimeType: detected.mimeType,
      sizeBytes: params.bytes.byteLength,
      updatedAtMs: params.nowMs,
    };
  }

  /** Removes all cached artwork for a single game. */
  async clearGame(gameId: string): Promise<void> {
    const key = sanitizeCacheKey(gameId);
    await rm(path.join(this.cacheRoot, key), { recursive: true, force: true });
  }
}
