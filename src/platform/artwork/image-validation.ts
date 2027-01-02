import { createHash } from 'node:crypto';
import path from 'node:path';

/** Maximum allowed size for any cached artwork file (10 MiB). */
export const MAX_ARTWORK_BYTES = 10 * 1024 * 1024;

export type AllowedArtworkExt = '.png' | '.jpg' | '.webp' | '.ico';

export interface DetectedImageFormat {
  ext: AllowedArtworkExt;
  mimeType: string;
}

/**
 * Verifies real image magic bytes (PNG, JPEG, WebP, ICO).
 * Rejects HTML error pages, JSON responses, SVGs (XSS vector), and truncated buffers.
 */
export function detectImageFormat(bytes: Uint8Array): DetectedImageFormat | null {
  if (bytes.byteLength < 12 || bytes.byteLength > MAX_ARTWORK_BYTES) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: '.png', mimeType: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: '.jpg', mimeType: 'image/jpeg' };
  }

  // WebP: RIFF????WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: '.webp', mimeType: 'image/webp' };
  }

  // ICO: 00 00 01 00
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return { ext: '.ico', mimeType: 'image/x-icon' };
  }

  return null;
}

/**
 * Produces a deterministic, filesystem-safe directory key for a game ID.
 * Prevents path separators, dots, colons, or Unicode tricks from escaping the cache root.
 */
export function sanitizeCacheKey(gameId: string): string {
  const cleaned = gameId
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const hash = createHash('sha256').update(gameId).digest('hex').slice(0, 10);
  return cleaned.length > 0 ? `${cleaned}-${hash}` : `game-${hash}`;
}

/** Builds a safe custom-protocol URL served by Electron main (`playshelf-art://cache/...`). */
export function buildArtworkUrl(relativePath: string): string {
  const posix = relativePath.replaceAll('\\', '/').replace(/^\/+/, '');
  return `playshelf-art://cache/${posix}`;
}

/**
 * Resolves a requested relative path strictly inside `cacheRoot`.
 * Returns `null` on any path-traversal attempt (`..`, absolute paths, null bytes, or prefix bypass).
 */
export function resolveSafeCachePath(cacheRoot: string, relativePath: string): string | null {
  if (!relativePath || relativePath.includes('\0') || path.isAbsolute(relativePath)) {
    return null;
  }
  const normalizedRoot = path.resolve(cacheRoot);
  const candidate = path.resolve(normalizedRoot, relativePath);
  const rootPrefix = normalizedRoot.endsWith(path.sep) ? normalizedRoot : `${normalizedRoot}${path.sep}`;
  if (!candidate.startsWith(rootPrefix)) {
    return null;
  }
  return candidate;
}
