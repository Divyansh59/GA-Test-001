import type { DiscoveredGame, TrackerSnapshot } from '../shared/types';

/** Discovers installed games from one or more launcher sources. */
export interface LibraryScannerAdapter {
  scanInstalledGames(): Promise<DiscoveredGame[]>;
}

/** Captures foreground window executable and global idle duration snapshots. */
export interface TrackerAdapter {
  readonly mode: 'windows-live' | 'demo';
  getSnapshot(timestampMs: number, isTrackingPaused: boolean): Promise<TrackerSnapshot>;
  dispose?(): Promise<void>;
}
