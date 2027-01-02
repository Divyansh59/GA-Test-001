import { DEFAULT_SETTINGS, recoverUnclosedSessions, TrackerEngine, type TrackerStatus } from '../../core';
import { DemoLibraryScanner, DemoTrackerAdapter } from '../../platform/demo/demo-adapter';
import type { ArtworkScanReport, ArtworkSlot } from '../../shared/artwork-types';
import type { IpcStateSnapshot, PlayShelfApi } from '../../shared/ipc-contracts';
import type { AppSettings, GameRecord, GameSource, PlayShelfDatabase, SessionRecord } from '../../shared/types';
import { exportToCsv, exportToJson } from '../../storage/exporters';
import { buildDemoSeedDatabase } from './demo-seed';

const STORAGE_KEY = 'playshelf:demo-db:v1';

export interface PlayShelfClientSnapshot {
  database: PlayShelfDatabase;
  tracker: TrackerStatus;
  adapterMode: 'windows-live' | 'demo';
  isTrackingPaused: boolean;
  isSimulatingIdle: boolean;
}

function loadFromLocalStorage(nowMs: number): PlayShelfDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return buildDemoSeedDatabase(nowMs);
    }
    const parsed = JSON.parse(raw) as Partial<PlayShelfDatabase>;
    if (
      parsed.schemaVersion !== 1 ||
      !Array.isArray(parsed.games) ||
      !Array.isArray(parsed.sessions)
    ) {
      return buildDemoSeedDatabase(nowMs);
    }
    const recovered = recoverUnclosedSessions(parsed.sessions);
    return {
      schemaVersion: 1,
      games: parsed.games,
      sessions: recovered.sessions,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
    };
  } catch {
    return buildDemoSeedDatabase(nowMs);
  }
}

function saveToLocalStorage(database: PlayShelfDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  } catch {
    // Ignore storage quota errors gracefully in demo mode.
  }
}

function fromIpcSnapshot(ipc: IpcStateSnapshot): PlayShelfClientSnapshot {
  return {
    database: ipc.database,
    tracker: ipc.tracker,
    adapterMode: ipc.adapterMode,
    isTrackingPaused: ipc.isTrackingPaused,
    isSimulatingIdle: false,
  };
}

/**
 * Unified PlayShelf client:
 * - In Electron (when `window.playshelfApi` exists), delegates all mutations & polling to main-process IPC.
 * - In browser preview / Playwright web E2E, runs the real TrackerEngine + DemoAdapter with localStorage.
 */
export class PlayShelfClient {
  private readonly ipc: PlayShelfApi | null;
  private database: PlayShelfDatabase;
  private ipcSnapshot: PlayShelfClientSnapshot | null = null;
  private readonly scanner = new DemoLibraryScanner();
  private readonly adapter = new DemoTrackerAdapter();
  private readonly engine: TrackerEngine;
  private readonly listeners = new Set<() => void>();

  private isTrackingPaused = false;
  private isSimulatingIdle = false;
  private timerId: number | null = null;
  private autoArtScanStarted = false;

  constructor(nowMs: number = Date.now()) {
    this.ipc = window.playshelfApi ?? null;
    this.database = loadFromLocalStorage(nowMs);
    this.engine = new TrackerEngine({
      games: this.database.games,
      settings: this.database.settings,
    });
    this.engine.events.on('session:ended', ({ session }) => {
      this.upsertSession(session);
    });
    this.engine.events.on('session:checkpoint', ({ session }) => {
      this.upsertSession(session);
    });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  startPolling(): void {
    if (this.timerId !== null) {
      return;
    }
    if (this.ipc) {
      const bridge = this.ipc;
      void bridge.getState().then((snap) => {
        this.applyIpcSnapshot(snap);
        if (
          !this.autoArtScanStarted &&
          snap.database.games.some((g) => !g.artwork?.assets.cover)
        ) {
          this.autoArtScanStarted = true;
          void bridge.scanAllArtwork(false).then((result) => {
            this.applyIpcSnapshot(result.snapshot);
          }).catch(() => undefined);
        }
      });
      this.timerId = window.setInterval(() => {
        void bridge.getState().then((snap) => {
          this.applyIpcSnapshot(snap);
        });
      }, 1_000);
      return;
    }
    this.timerId = window.setInterval(() => {
      void this.tick(Date.now());
    }, 1_000);
  }

  stopPolling(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  async tick(nowMs: number = Date.now()): Promise<void> {
    if (this.ipc) {
      this.applyIpcSnapshot(await this.ipc.getState());
      return;
    }
    const snapshot = await this.adapter.getSnapshot(nowMs, this.isTrackingPaused);
    this.engine.tick(snapshot);
    this.notify();
  }

  getSnapshot(): PlayShelfClientSnapshot {
    if (this.ipc && this.ipcSnapshot) {
      return this.ipcSnapshot;
    }
    return {
      database: {
        schemaVersion: this.database.schemaVersion,
        games: this.database.games.map((g) => ({
          ...g,
          executablePaths: [...g.executablePaths],
          tags: [...g.tags],
        })),
        sessions: this.database.sessions.map((s) => ({
          ...s,
          dailyBuckets: { ...s.dailyBuckets },
        })),
        settings: { ...this.database.settings },
      },
      tracker: this.engine.getStatus(),
      adapterMode: this.adapter.mode,
      isTrackingPaused: this.isTrackingPaused,
      isSimulatingIdle: this.isSimulatingIdle,
    };
  }

  async togglePauseTracking(): Promise<void> {
    if (this.ipc) {
      this.applyIpcSnapshot(await this.ipc.togglePauseTracking());
      return;
    }
    this.isTrackingPaused = !this.isTrackingPaused;
    await this.tick(Date.now());
  }

  async startDemoSession(gameId: string): Promise<void> {
    if (this.ipc) {
      return;
    }
    const game = this.database.games.find((g) => g.id === gameId);
    if (!game) {
      return;
    }
    this.isTrackingPaused = false;
    this.isSimulatingIdle = false;
    this.adapter.startGame({
      externalId: game.id,
      source: game.source,
      title: game.title,
      installDir: game.installDir,
      executableHints: game.executablePaths,
    });
    await this.tick(Date.now());
  }

  async toggleDemoIdle(): Promise<void> {
    if (this.ipc) {
      return;
    }
    this.isSimulatingIdle = !this.isSimulatingIdle;
    this.adapter.setIdleDuration(
      this.isSimulatingIdle ? this.database.settings.idleThresholdMs + 1_000 : 0,
    );
    await this.tick(Date.now());
  }

  stopDemoSession(): void {
    if (this.ipc) {
      return;
    }
    this.adapter.stop();
    this.isSimulatingIdle = false;
    const ended = this.engine.flush(Date.now());
    if (ended) {
      this.upsertSession(ended);
    }
    this.notify();
  }

  async rescanLibrary(): Promise<number> {
    if (this.ipc) {
      const result = await this.ipc.rescanLibrary();
      this.applyIpcSnapshot(result.snapshot);
      return result.scannedCount;
    }
    const discovered = await this.scanner.scanInstalledGames();
    const byId = new Map(this.database.games.map((g) => [g.id, g]));
    const nowMs = Date.now();
    for (const item of discovered) {
      const id = `${item.source}:${item.externalId}`;
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          title: item.title,
          source: item.source,
          installDir: item.installDir,
          executablePaths: [...item.executableHints],
          excluded: false,
          idleThresholdOverrideMs: null,
          notes: '',
          tags: [],
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        });
      }
    }
    this.database.games = [...byId.values()];
    this.engine.setGames(this.database.games);
    saveToLocalStorage(this.database);
    this.notify();
    return discovered.length;
  }

  updateGame(
    gameId: string,
    patch: Partial<Pick<GameRecord, 'excluded' | 'idleThresholdOverrideMs' | 'notes' | 'tags'>>,
  ): void {
    if (this.ipc) {
      void this.ipc.updateGame(gameId, patch).then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return;
    }
    this.database.games = this.database.games.map((g) =>
      g.id === gameId ? { ...g, ...patch, updatedAtMs: Date.now() } : g,
    );
    this.engine.setGames(this.database.games);
    saveToLocalStorage(this.database);
    this.notify();
  }

  addCustomGame(title: string, executablePath: string): GameRecord | null {
    if (this.ipc) {
      void this.ipc.addCustomGame(title, executablePath).then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return null;
    }
    const trimmedTitle = title.trim();
    const trimmedExe = executablePath.trim();
    const nowMs = Date.now();
    const installDir = trimmedExe.replace(/[\\/][^\\/]+$/, '') || trimmedExe;
    const record: GameRecord = {
      id: `custom:${nowMs.toString(36)}`,
      title: trimmedTitle,
      source: 'custom',
      installDir,
      executablePaths: [trimmedExe],
      excluded: false,
      idleThresholdOverrideMs: null,
      notes: '',
      tags: [],
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    this.database.games = [record, ...this.database.games];
    this.engine.setGames(this.database.games);
    saveToLocalStorage(this.database);
    this.notify();
    return record;
  }

  deleteSession(sessionId: string): void {
    if (this.ipc) {
      void this.ipc.deleteSession(sessionId).then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return;
    }
    this.database.sessions = this.database.sessions.filter((s) => s.id !== sessionId);
    saveToLocalStorage(this.database);
    this.notify();
  }

  removeGame(gameId: string): void {
    if (this.ipc) {
      void this.ipc.removeGame(gameId).then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return;
    }
    this.database.games = this.database.games.filter((g) => g.id !== gameId);
    this.database.sessions = this.database.sessions.filter((s) => s.gameId !== gameId);
    this.engine.setGames(this.database.games);
    saveToLocalStorage(this.database);
    this.notify();
  }

  updateSettings(patch: Partial<AppSettings>): void {
    if (this.ipc) {
      void this.ipc.updateSettings(patch).then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return;
    }
    this.database.settings = { ...this.database.settings, ...patch };
    this.engine.setSettings(this.database.settings);
    saveToLocalStorage(this.database);
    this.notify();
  }

  exportData(format: 'json' | 'csv'): string {
    const targetDb = this.ipcSnapshot ? this.ipcSnapshot.database : this.database;
    return format === 'json' ? exportToJson(targetDb) : exportToCsv(targetDb);
  }

  clearAllData(): void {
    if (this.ipc) {
      void this.ipc.clearAllData().then((snap) => {
        this.applyIpcSnapshot(snap);
      });
      return;
    }
    this.stopDemoSession();
    this.database = {
      schemaVersion: 1,
      games: [],
      sessions: [],
      settings: { ...this.database.settings },
    };
    this.engine.setGames([]);
    saveToLocalStorage(this.database);
    this.notify();
  }

  async scanAllArtwork(forceRefresh = false): Promise<ArtworkScanReport | null> {
    if (!this.ipc) {
      return null;
    }
    const result = await this.ipc.scanAllArtwork(forceRefresh);
    this.applyIpcSnapshot(result.snapshot);
    return result.report;
  }

  async setManualArtworkMatch(
    gameId: string,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
  ): Promise<ArtworkScanReport | null> {
    if (!this.ipc) {
      return null;
    }
    const result = await this.ipc.setManualArtworkMatch(gameId, overrideSource, overrideStoreId);
    this.applyIpcSnapshot(result.snapshot);
    return result.report;
  }

  async overrideArtworkSlotFile(gameId: string, slot: ArtworkSlot): Promise<void> {
    if (!this.ipc) {
      return;
    }
    const updated = await this.ipc.overrideArtworkSlotFile(gameId, slot);
    if (updated) {
      this.applyIpcSnapshot(updated);
    }
  }

  private applyIpcSnapshot(ipc: IpcStateSnapshot): void {
    this.ipcSnapshot = fromIpcSnapshot(ipc);
    this.database = ipc.database;
    this.notify();
  }

  private upsertSession(session: SessionRecord): void {
    const idx = this.database.sessions.findIndex((s) => s.id === session.id);
    if (idx === -1) {
      this.database.sessions = [session, ...this.database.sessions];
    } else {
      const next = [...this.database.sessions];
      next[idx] = session;
      this.database.sessions = next;
    }
    saveToLocalStorage(this.database);
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}
