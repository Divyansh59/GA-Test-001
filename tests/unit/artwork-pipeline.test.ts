import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ArtworkCache,
  ArtworkService,
  buildArtworkUrl,
  buildSteamCdnCandidates,
  detectImageFormat,
  fetchGogStoreCandidates,
  findLocalLauncherArtwork,
  MAX_ARTWORK_BYTES,
  parseMicrosoftGameConfigAssets,
  resolveSafeCachePath,
  sanitizeCacheKey,
  type FetchLike,
} from '../../src/platform';
import type { GameRecord } from '../../src/shared/types';

// Minimal valid magic-byte payloads (>= 12 bytes)
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const ICO_BYTES = new Uint8Array([0x00, 0x00, 0x01, 0x00, 1, 0, 16, 16, 0, 0, 1, 0]);
const HTML_BYTES = new TextEncoder().encode('<!DOCTYPE html><html>404 Not Found</html>');
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

function makeGame(overrides: Partial<GameRecord> = {}): GameRecord {
  return {
    id: 'steam:1145350',
    title: 'Hades II',
    source: 'steam',
    installDir: 'C:\\SteamLibrary\\steamapps\\common\\Hades II',
    executablePaths: ['C:\\SteamLibrary\\steamapps\\common\\Hades II\\Ship\\Hades2.exe'],
    excluded: false,
    idleThresholdOverrideMs: null,
    notes: '',
    tags: [],
    createdAtMs: 1_000,
    updatedAtMs: 1_000,
    ...overrides,
  };
}

function mockResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: () => {
      const buf = body instanceof Uint8Array ? body : new Uint8Array(0);
      const copy = new Uint8Array(buf.byteLength);
      copy.set(buf);
      return Promise.resolve(copy.buffer);
    },
    json: () => Promise.resolve(body),
  };
}

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('Stage 1 Real Game Artwork Pipeline (AC-15..AC-18)', () => {
  it('UNIT-16: validates real image magic bytes and rejects HTML/SVG/oversized buffers', () => {
    expect(detectImageFormat(PNG_BYTES)).toEqual({ ext: '.png', mimeType: 'image/png' });
    expect(detectImageFormat(JPG_BYTES)).toEqual({ ext: '.jpg', mimeType: 'image/jpeg' });
    expect(detectImageFormat(WEBP_BYTES)).toEqual({ ext: '.webp', mimeType: 'image/webp' });
    expect(detectImageFormat(ICO_BYTES)).toEqual({ ext: '.ico', mimeType: 'image/x-icon' });
    expect(detectImageFormat(HTML_BYTES)).toBeNull();
    expect(detectImageFormat(SVG_BYTES)).toBeNull();
    expect(detectImageFormat(new Uint8Array(4))).toBeNull();
    expect(detectImageFormat(new Uint8Array(MAX_ARTWORK_BYTES + 1))).toBeNull();
  });

  it('UNIT-16: blocks path traversal in cache keys and protocol path resolution', () => {
    const key = sanitizeCacheKey('steam:../../etc/passwd');
    expect(key).not.toContain('..');
    expect(key).not.toContain('/');
    expect(buildArtworkUrl(`${key}/cover.jpg`)).toBe(`playshelf-art://cache/${key}/cover.jpg`);

    const root = '/tmp/playshelf-art-cache';
    expect(resolveSafeCachePath(root, `${key}/cover.jpg`)).toBe(path.resolve(root, key, 'cover.jpg'));
    expect(resolveSafeCachePath(root, '../secret.txt')).toBeNull();
    expect(resolveSafeCachePath(root, '/etc/passwd')).toBeNull();
    expect(resolveSafeCachePath(root, 'bad\0path.png')).toBeNull();
  });

  it('UNIT-16: atomically caches artwork and clears stale extensions when replaced', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'playshelf-art-cache-'));
    tempDirs.push(root);
    const cache = new ArtworkCache(root);

    const first = await cache.writeAsset({
      gameId: 'steam:1145350',
      slot: 'cover',
      bytes: JPG_BYTES,
      origin: 'official-store',
      originDetail: 'Steam CDN (1145350)',
      nowMs: 1_000,
    });
    expect(first.url).toMatch(/^playshelf-art:\/\/cache\/steam_1145350-[a-f0-9]+\/cover\.jpg$/);

    const second = await cache.writeAsset({
      gameId: 'steam:1145350',
      slot: 'cover',
      bytes: PNG_BYTES,
      origin: 'manual',
      originDetail: 'Manual override',
      nowMs: 2_000,
    });
    expect(second.mimeType).toBe('image/png');
    const keyDir = path.dirname(path.join(root, second.relativePath));
    expect(await readdir(keyDir)).toEqual(['cover.png']);

    await expect(
      cache.writeAsset({
        gameId: 'steam:1145350',
        slot: 'hero',
        bytes: HTML_BYTES,
        origin: 'official-store',
        originDetail: 'Bad HTML',
        nowMs: 3_000,
      }),
    ).rejects.toThrow(/Rejected invalid/);
  });

  it('UNIT-15: parses Xbox MicrosoftGame.config asset paths and ignores traversal paths', () => {
    const xml = `
      <Game>
        <ShellVisuals
          Square150x150Logo="Assets\\Cover.png"
          Square44x44Logo="Assets\\Icon.png"
          SplashScreenImage="Assets\\Splash.jpg"
          Logo="..\\escape.png"
        />
      </Game>
    `;
    const found = parseMicrosoftGameConfigAssets(xml, 'C:\\XboxGames\\Halo\\Content');
    expect(found.map((c) => c.slot)).toEqual(['cover', 'hero', 'icon']);
  });

  it('UNIT-15: prefers local launcher files over official store CDN and IGDB', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'playshelf-art-svc-'));
    tempDirs.push(root);

    const steamCacheDir = path.join(root, 'steam', 'appcache', 'librarycache');
    const fetchMock = vi.fn<FetchLike>(() => Promise.resolve(mockResponse(200, JPG_BYTES)));

    const service = new ArtworkService({
      cacheRoot: path.join(root, 'cache'),
      fetchImpl: fetchMock,
      readBinaryFile: () => Promise.resolve(PNG_BYTES),
      localScanner: {
        steamRoot: path.join(root, 'steam'),
        exists: (p) => Promise.resolve(p === path.join(steamCacheDir, '1145350_library_600x900.jpg')),
        listDir: () => Promise.resolve([]),
      },
    });

    const { artwork, report } = await service.resolveGameArtwork(makeGame(), 5_000);
    expect(artwork.assets.cover?.origin).toBe('local-launcher');
    expect(artwork.assets.hero?.origin).toBe('official-store');
    expect(artwork.assets.logo?.origin).toBe('official-store');
    expect(artwork.assets.icon?.origin).toBe('official-store');
    expect(report.status).toBe('complete');
    expect(report.failures).toEqual([]);
  });

  it('UNIT-15: builds Steam CDN URLs and fetches GOG v2 API metadata cleanly', async () => {
    expect(buildSteamCdnCandidates('not-an-id')).toEqual([]);
    expect(buildSteamCdnCandidates('367520').length).toBeGreaterThanOrEqual(4);

    const gogFetch: FetchLike = () =>
      Promise.resolve(
        mockResponse(200, {
          _links: {
            boxArtImage: { href: 'https://images.gog-statics.com/cover.jpg' },
            backgroundImage: { href: 'https://images.gog-statics.com/hero.jpg' },
            logo: { href: 'https://images.gog-statics.com/logo.png' },
            icon: { href: 'https://images.gog-statics.com/icon.png' },
          },
        }),
      );
    const res = await fetchGogStoreCandidates('1423049311', gogFetch);
    expect(res.candidates.map((c) => c.slot)).toEqual(['cover', 'hero', 'logo', 'icon']);
  });

  it('UNIT-15/18: uses optional IGDB credentials only when provided and reports missing art honestly', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'playshelf-art-igdb-'));
    tempDirs.push(root);

    const game = makeGame({
      id: 'epic:celeste-epic',
      title: 'Celeste',
      source: 'epic',
      installDir: '',
    });

    // Without credentials: zero fake art, explicit failure entries recorded.
    const noCredService = new ArtworkService({
      cacheRoot: path.join(root, 'cache-none'),
      fetchImpl: () => Promise.reject(new Error('offline')),
      localScanner: { exists: () => Promise.resolve(false), listDir: () => Promise.resolve([]) },
    });
    const noCredResult = await noCredService.scanLibraryArtwork([game], 1_000);
    expect(noCredResult.report.missingCount).toBe(1);
    expect(noCredResult.report.games[0]?.failures.some((f) => f.origin === 'igdb')).toBe(true);

    // With user-supplied credentials: resolves cover + hero from IGDB.
    const igdbFetch: FetchLike = (url) => {
      if (url.includes('id.twitch.tv')) {
        return Promise.resolve(mockResponse(200, { access_token: 'tok-test' }));
      }
      if (url.includes('api.igdb.com')) {
        return Promise.resolve(
          mockResponse(200, [
            {
              id: 26226,
              name: 'Celeste',
              cover: { image_id: 'co1xyz' },
              artworks: [{ image_id: 'ar1abc' }],
            },
          ]),
        );
      }
      return Promise.resolve(mockResponse(200, JPG_BYTES));
    };

    const igdbService = new ArtworkService({
      cacheRoot: path.join(root, 'cache-igdb'),
      fetchImpl: igdbFetch,
      localScanner: { exists: () => Promise.resolve(false), listDir: () => Promise.resolve([]) },
      getIgdbCredentials: () => ({ clientId: 'user-client', clientSecret: 'user-secret' }),
    });
    const igdbResult = await igdbService.resolveGameArtwork(game, 2_000);
    expect(igdbResult.artwork.assets.cover?.origin).toBe('igdb');
    expect(igdbResult.artwork.assets.hero?.origin).toBe('igdb');
    expect(igdbResult.report.status).toBe('partial');
  });

  it('UNIT-17: supports manual match override and preserves manual file overrides across rescans', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'playshelf-art-manual-'));
    tempDirs.push(root);
    const localCover = path.join(root, 'custom-cover.png');
    await writeFile(localCover, PNG_BYTES);

    const service = new ArtworkService({
      cacheRoot: path.join(root, 'cache'),
      fetchImpl: () => Promise.resolve(mockResponse(200, JPG_BYTES)),
      localScanner: { exists: () => Promise.resolve(false), listDir: () => Promise.resolve([]) },
    });

    const gogGame = makeGame({
      id: 'gog:cyberpunk-2077',
      title: 'Cyberpunk 2077',
      source: 'gog',
    });

    const matched = await service.setManualMatch(gogGame, 'steam', '1091500', 1_000);
    expect(matched.artwork.manualLocked).toBe(true);
    expect(matched.artwork.overrideSource).toBe('steam');
    expect(matched.artwork.overrideStoreId).toBe('1091500');
    expect(matched.artwork.assets.cover?.originDetail).toContain('1091500');

    const withLocal = await service.overrideSlotFromFile(
      { ...gogGame, artwork: matched.artwork },
      'cover',
      localCover,
      2_000,
    );
    expect(withLocal.assets.cover?.origin).toBe('manual');
    const cachedBytes = await readFile(path.join(root, 'cache', withLocal.assets.cover?.relativePath ?? ''));
    expect(detectImageFormat(new Uint8Array(cachedBytes))?.mimeType).toBe('image/png');

    // Force automatic rescan: manual cover must stay untouched.
    const rescanned = await service.resolveGameArtwork(
      { ...gogGame, artwork: withLocal },
      3_000,
      true,
    );
    expect(rescanned.artwork.assets.cover?.origin).toBe('manual');
  });

  it('UNIT-15: checks GOG/Epic/Xbox/standalone local artwork folders safely and clears cache', async () => {
    const gogLocal = await findLocalLauncherArtwork(
      makeGame({ id: 'gog:1423049311', source: 'gog', installDir: 'C:\\GOG Games\\CP2077' }),
      {
        gogProgramData: 'C:\\ProgramData\\GOG.com\\Galaxy',
        exists: (p) => Promise.resolve(p.endsWith('goggame-1423049311.ico')),
        listDir: () => Promise.resolve(['cover_art.jpg', 'hero_bg.jpg', 'logo.png']),
      },
    );
    expect(gogLocal.map((c) => c.slot).sort()).toEqual(['cover', 'hero', 'icon', 'logo']);

    const epicLocal = await findLocalLauncherArtwork(
      makeGame({ id: 'epic:celeste-id', source: 'epic', installDir: 'C:\\Epic\\Celeste' }),
      {
        epicProgramData: 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data',
        exists: (p) => Promise.resolve(p.endsWith('cover.png')),
        listDir: () => Promise.resolve(['celeste-id_box.jpg']),
      },
    );
    expect(epicLocal.map((c) => c.slot)).toEqual(['cover', 'cover']);

    const xboxLocal = await findLocalLauncherArtwork(
      makeGame({ id: 'xbox:halo', source: 'xbox', installDir: 'C:\\XboxGames\\Halo' }),
      {
        exists: (p) => Promise.resolve(p.endsWith('MicrosoftGame.config') || p.endsWith('Cover.png')),
        readText: () =>
          Promise.resolve('<Game><ShellVisuals Square150x150Logo="Assets\\Cover.png" /></Game>'),
        listDir: () => Promise.resolve([]),
      },
    );
    expect(xboxLocal.map((c) => c.slot)).toEqual(['cover']);

    const gogBad = await fetchGogStoreCandidates('bad-id', () =>
      Promise.resolve(mockResponse(404, {})),
    );
    expect(gogBad.error).toMatch(/Non-numeric/);

    const root = await mkdtemp(path.join(tmpdir(), 'playshelf-art-clear-'));
    tempDirs.push(root);
    const cacheRoot = path.join(root, 'cache');
    const cache = new ArtworkCache(cacheRoot);
    expect(cache.getRoot()).toBe(cacheRoot);
    const service = new ArtworkService({ cacheRoot });
    expect(service.getCacheRoot()).toBe(cacheRoot);
    await cache.writeAsset({
      gameId: 'steam:1',
      slot: 'cover',
      bytes: PNG_BYTES,
      origin: 'manual',
      originDetail: 'test',
      nowMs: 1,
    });
    await service.clearGameArtwork('steam:1');
    expect(await readdir(cacheRoot)).toEqual([]);
  });
});
