import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  ArtworkService,
  DEMO_DISCOVERED_GAMES,
  WindowsLibraryScanner,
} from '../dist-electron/platform/index.js';

/**
 * Stage 1 Artwork Scan Report CLI.
 * On Windows, scans your real installed Steam, GOG, Epic, and Xbox games and resolves:
 *   1) Local launcher files
 *   2) Official store sources (by launcher ID)
 *   3) Optional IGDB fallback (only if PLAYSHELF_IGDB_CLIENT_ID & PLAYSHELF_IGDB_CLIENT_SECRET are set)
 *
 * Usage:
 *   npm run build:main && node scripts/scan-artwork.mjs
 */
async function main() {
  const isDemo = process.platform !== 'win32' || process.argv.includes('--demo');
  const cacheRoot = path.join(os.tmpdir(), 'playshelf-stage1-art-cache');
  await mkdir(cacheRoot, { recursive: true });

  const discovered = isDemo
    ? [...DEMO_DISCOVERED_GAMES]
    : await new WindowsLibraryScanner().scanInstalledGames();

  const games = discovered.map((d) => ({
    id: `${d.source}:${d.externalId}`,
    title: d.title,
    source: d.source,
    installDir: d.installDir,
    executablePaths: [...d.executableHints],
    excluded: false,
    idleThresholdOverrideMs: null,
    notes: '',
    tags: [],
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  }));

  const clientId = process.env['PLAYSHELF_IGDB_CLIENT_ID']?.trim();
  const clientSecret = process.env['PLAYSHELF_IGDB_CLIENT_SECRET']?.trim();
  const service = new ArtworkService({
    cacheRoot,
    getIgdbCredentials: () => (clientId && clientSecret ? { clientId, clientSecret } : null),
  });

  const { report } = await service.scanLibraryArtwork(games, Date.now(), true);
  const reportPath = path.join(cacheRoot, 'artwork-report.json');
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8');

  console.log(`Mode: ${isDemo ? 'demo (non-Windows host)' : 'windows-live'}`);
  console.log(`Cache: ${cacheRoot}`);
  console.log(
    `Summary: ${report.totalGames} games | ${report.completeCount} complete | ${report.partialCount} partial | ${report.missingCount} missing`,
  );
  console.log('');

  for (const game of report.games) {
    const slots = ['cover', 'hero', 'logo', 'icon']
      .map((slot) => `${slot}:${game.found[slot] ? game.found[slot].origin : 'MISSING'}`)
      .join('  ');
    console.log(`[${game.status.toUpperCase()}] ${game.title} (${game.gameId}) -> ${slots}`);
    for (const fail of game.failures) {
      console.log(`   ! ${fail.slot} (${fail.origin}): ${fail.reason}`);
    }
  }
  console.log(`\nFull JSON report written to: ${reportPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
