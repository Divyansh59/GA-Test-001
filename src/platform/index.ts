export type { LibraryScannerAdapter, TrackerAdapter } from './interfaces';
export { DemoLibraryScanner, DemoTrackerAdapter } from './demo/demo-adapter';
export { DEMO_DISCOVERED_GAMES } from './demo/demo-games';
export { parseEpicManifest } from './windows/epic-parser';
export {
  parseGogRegistryOutput,
  parseWin32SnapshotLine,
  parseXboxAppxJson,
} from './windows/launcher-parser';
export {
  parseSteamAppManifest,
  parseSteamLibraryFolders,
  parseSteamRegistryPath,
} from './windows/steam-parser';
export { Win32TrackerAdapter } from './windows/win32-tracker';
export { WindowsLibraryScanner } from './windows/windows-scanners';
export { ArtworkCache } from './artwork/artwork-cache';
export { ArtworkService } from './artwork/artwork-service';
export {
  buildArtworkUrl,
  detectImageFormat,
  MAX_ARTWORK_BYTES,
  resolveSafeCachePath,
  sanitizeCacheKey,
} from './artwork/image-validation';
export {
  extractLauncherExternalId,
  findLocalLauncherArtwork,
  parseMicrosoftGameConfigAssets,
} from './artwork/local-art-scanner';
export {
  buildSteamCdnCandidates,
  fetchGogStoreCandidates,
  findIgdbCandidates,
  findOfficialStoreCandidates,
  type FetchLike,
} from './artwork/store-art-providers';
