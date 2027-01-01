export type { LibraryScannerAdapter, TrackerAdapter } from './interfaces';
export { DemoLibraryScanner, DemoTrackerAdapter } from './demo/demo-adapter';
export { DEMO_DISCOVERED_GAMES } from './demo/demo-games';
export { parseEpicManifest } from './windows/epic-parser';
export {
  parseGogRegistryOutput,
  parseWin32SnapshotLine,
  parseXboxAppxJson,
} from './windows/launcher-parser';
export { parseSteamAppManifest, parseSteamLibraryFolders } from './windows/steam-parser';
export { Win32TrackerAdapter } from './windows/win32-tracker';
export { WindowsLibraryScanner } from './windows/windows-scanners';
