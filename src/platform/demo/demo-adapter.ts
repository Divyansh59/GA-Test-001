import type { DiscoveredGame, TrackerSnapshot } from '../../shared/types';
import type { LibraryScannerAdapter, TrackerAdapter } from '../interfaces';
import { DEMO_DISCOVERED_GAMES } from './demo-games';

/** Deterministic demo library scanner for non-Windows dev environments and CI tests. */
export class DemoLibraryScanner implements LibraryScannerAdapter {
  constructor(private readonly games: readonly DiscoveredGame[] = DEMO_DISCOVERED_GAMES) {}

  scanInstalledGames(): Promise<DiscoveredGame[]> {
    return Promise.resolve(
      this.games.map((game) => ({
        ...game,
        executableHints: [...game.executableHints],
      })),
    );
  }
}

/** Deterministic controllable foreground/idle simulator for demos, previews, and Playwright E2E. */
export class DemoTrackerAdapter implements TrackerAdapter {
  readonly mode = 'demo' as const;

  private activeGame: DiscoveredGame | null = null;
  private idleDurationMs = 0;

  startGame(game: DiscoveredGame): void {
    this.activeGame = game;
    this.idleDurationMs = 0;
  }

  stop(): void {
    this.activeGame = null;
    this.idleDurationMs = 0;
  }

  setIdleDuration(idleDurationMs: number): void {
    this.idleDurationMs = Math.max(0, idleDurationMs);
  }

  getSnapshot(timestampMs: number, isTrackingPaused: boolean): Promise<TrackerSnapshot> {
    const exePath = this.activeGame?.executableHints[0] ?? null;
    const processName = exePath ? (exePath.split(/[\\/]/).pop() ?? null) : null;
    return Promise.resolve({
      timestampMs,
      foregroundExePath: exePath,
      foregroundProcessName: processName,
      foregroundWindowTitle: this.activeGame?.title ?? null,
      idleDurationMs: this.idleDurationMs,
      isTrackingPaused,
    });
  }
}
