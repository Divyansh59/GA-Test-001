import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session } from 'electron';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { TrackerEngine } from '../core';
import {
  ArtworkService,
  DemoLibraryScanner,
  DemoTrackerAdapter,
  detectImageFormat,
  resolveSafeCachePath,
  Win32TrackerAdapter,
  WindowsLibraryScanner,
  type LibraryScannerAdapter,
  type TrackerAdapter,
} from '../platform';
import type { ArtworkScanReport, IgdbCredentials } from '../shared/artwork-types';
import type { IpcStateSnapshot } from '../shared/ipc-contracts';
import type { AppInfo } from '../shared/types';
import { JsonFileStore } from '../storage';
import { registerIpcHandlers } from './ipc-handlers';

/**
 * HUMAN-ONLY ZONE: Electron main process security boundary & OS lifecycle wiring.
 * Forbidden: nodeIntegration: true, contextIsolation: false, sandbox: false, webSecurity: false.
 */
const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data: playshelf-art:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'playshelf-art',
    privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false },
  },
]);

let mainWindow: BrowserWindow | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let isTickInFlight = false;
let isTrackingPaused = false;
let isQuitting = false;
let latestArtworkReport: ArtworkScanReport | null = null;

function applySecurityHeaders(): void {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [CONTENT_SECURITY_POLICY],
      },
    });
  });
}

function readOptionalEnvIgdbCredentials(): IgdbCredentials | null {
  const clientId = process.env['PLAYSHELF_IGDB_CLIENT_ID']?.trim();
  const clientSecret = process.env['PLAYSHELF_IGDB_CLIENT_SECRET']?.trim();
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

function registerArtworkProtocol(cacheRoot: string): void {
  protocol.handle('playshelf-art', async (request) => {
    if (request.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405 });
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(request.url);
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
    if (parsedUrl.hostname !== 'cache') {
      return new Response('Forbidden', { status: 403 });
    }
    const relativePath = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '');
    const safePath = resolveSafeCachePath(cacheRoot, relativePath);
    if (!safePath) {
      return new Response('Forbidden', { status: 403 });
    }
    try {
      const buf = await readFile(safePath);
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      const format = detectImageFormat(bytes);
      if (!format) {
        return new Response('Unsupported Media Type', { status: 415 });
      }
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': format.mimeType,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'public, max-age=86400',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

function createMainWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  const window = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0B0D12',
    title: 'PlayShelf',
    frame: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../../build/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith('file://')) {
      event.preventDefault();
    }
  });

  window.once('ready-to-show', () => {
    window.show();
  });

  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  const rendererEntry = path.join(__dirname, '../../dist/index.html');
  void window.loadFile(rendererEntry);

  return window;
}

async function bootstrap(): Promise<void> {
  const singleInstance = app.requestSingleInstanceLock();
  if (!singleInstance) {
    app.quit();
    return;
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  const dataPath = path.join(app.getPath('userData'), 'playshelf-data.json');
  const store = new JsonFileStore(dataPath);
  const { database: initialDb } = await store.init();

  const useWindowsAdapters = process.platform === 'win32' && initialDb.settings.adapterMode !== 'demo';
  const scanner: LibraryScannerAdapter = useWindowsAdapters
    ? new WindowsLibraryScanner()
    : new DemoLibraryScanner();
  const adapter: TrackerAdapter = useWindowsAdapters
    ? new Win32TrackerAdapter()
    : new DemoTrackerAdapter();

  const engine = new TrackerEngine({
    games: initialDb.games,
    settings: initialDb.settings,
  });

  let suppressPersist = false;
  let flushComplete = false;

  const persistSession = (sessionRecord: Parameters<typeof store.saveSession>[0]): Promise<void> => {
    if (suppressPersist) {
      return Promise.resolve();
    }
    return store.saveSession(sessionRecord).then(() => undefined).catch(() => undefined);
  };
  engine.events.on('session:checkpoint', ({ session: s }) => {
    void persistSession(s);
  });
  engine.events.on('session:ended', ({ session: s }) => {
    void persistSession(s);
  });

  const buildSnapshot = async (): Promise<IpcStateSnapshot> => ({
    database: await store.getState(),
    tracker: engine.getStatus(),
    adapterMode: adapter.mode,
    isTrackingPaused,
  });

  const runTick = async (): Promise<void> => {
    if (isTickInFlight || isQuitting) {
      return;
    }
    isTickInFlight = true;
    try {
      const snap = await adapter.getSnapshot(Date.now(), isTrackingPaused);
      engine.tick(snap);
    } finally {
      isTickInFlight = false;
    }
  };

  let activePollMs = initialDb.settings.pollIntervalMs;
  const startPolling = (intervalMs: number): void => {
    if (pollTimer) {
      clearInterval(pollTimer);
    }
    activePollMs = intervalMs;
    pollTimer = setInterval(() => {
      void runTick();
    }, activePollMs);
  };

  const buildAppInfo = (): AppInfo => ({
    name: 'PlayShelf',
    version: app.getVersion(),
    platform: process.platform,
    adapterMode: adapter.mode,
  });

  const artworkCacheRoot = path.join(app.getPath('userData'), 'art-cache');
  const artworkService = new ArtworkService({
    cacheRoot: artworkCacheRoot,
    getIgdbCredentials: readOptionalEnvIgdbCredentials,
  });

  applySecurityHeaders();
  registerArtworkProtocol(artworkCacheRoot);
  registerIpcHandlers(ipcMain, {
    getAppInfo: buildAppInfo,
    getState: buildSnapshot,
    togglePauseTracking: async () => {
      isTrackingPaused = !isTrackingPaused;
      await runTick();
      return buildSnapshot();
    },
    rescanLibrary: async () => {
      const discovered = await scanner.scanInstalledGames();
      await store.upsertGames(discovered, Date.now());
      const next = await store.getState();
      engine.setGames(next.games);
      return { scannedCount: discovered.length, snapshot: await buildSnapshot() };
    },
    addCustomGame: async (title, executablePath) => {
      await store.addCustomGame({ title, executablePath }, Date.now());
      const next = await store.getState();
      engine.setGames(next.games);
      return buildSnapshot();
    },
    updateGame: async (gameId, patch) => {
      await store.updateGame(gameId, patch, Date.now());
      const next = await store.getState();
      engine.setGames(next.games);
      return buildSnapshot();
    },
    removeGame: async (gameId) => {
      await store.removeGame(gameId);
      await artworkService.clearGameArtwork(gameId);
      const next = await store.getState();
      engine.setGames(next.games);
      return buildSnapshot();
    },
    deleteSession: async (sessionId) => {
      await store.deleteSession(sessionId);
      return buildSnapshot();
    },
    updateSettings: async (patch) => {
      const updated = await store.updateSettings(patch);
      engine.setSettings(updated);
      if (updated.pollIntervalMs !== activePollMs) {
        startPolling(updated.pollIntervalMs);
      }
      if (process.platform === 'win32' && patch.launchOnStartup !== undefined) {
        app.setLoginItemSettings({ openAtLogin: updated.launchOnStartup });
      }
      return buildSnapshot();
    },
    exportData: (format) => store.exportData(format),
    clearAllData: async () => {
      suppressPersist = true;
      try {
        engine.flush(Date.now());
        engine.setGames([]);
        await store.clearAllData();
      } finally {
        suppressPersist = false;
      }
      return buildSnapshot();
    },
    minimizeWindow: () => {
      mainWindow?.minimize();
    },
    toggleMaximizeWindow: () => {
      if (!mainWindow) {
        return false;
      }
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        return false;
      }
      mainWindow.maximize();
      return true;
    },
    closeWindow: () => {
      mainWindow?.close();
    },
    isWindowMaximized: () => mainWindow?.isMaximized() ?? false,
    scanAllArtwork: async (forceRefresh = false) => {
      const current = await store.getState();
      const { updates, report } = await artworkService.scanLibraryArtwork(
        current.games,
        Date.now(),
        forceRefresh,
      );
      for (const update of updates) {
        await store.updateGame(update.gameId, { artwork: update.artwork }, Date.now());
      }
      latestArtworkReport = report;
      const next = await store.getState();
      engine.setGames(next.games);
      return { report, snapshot: await buildSnapshot() };
    },
    getArtworkReport: () => Promise.resolve(latestArtworkReport),
    setManualArtworkMatch: async (gameId, overrideSource, overrideStoreId) => {
      const current = await store.getState();
      const game = current.games.find((g) => g.id === gameId);
      if (!game) {
        throw new Error(`Game not found: ${gameId}`);
      }
      const { artwork, report: gameReport } = await artworkService.setManualMatch(
        game,
        overrideSource,
        overrideStoreId,
        Date.now(),
      );
      await store.updateGame(gameId, { artwork }, Date.now());
      const next = await store.getState();
      engine.setGames(next.games);
      const games = latestArtworkReport
        ? latestArtworkReport.games.map((g) => (g.gameId === gameId ? gameReport : g))
        : [gameReport];
      const report: ArtworkScanReport = {
        generatedAtMs: Date.now(),
        totalGames: games.length,
        completeCount: games.filter((g) => g.status === 'complete').length,
        partialCount: games.filter((g) => g.status === 'partial').length,
        missingCount: games.filter((g) => g.status === 'missing').length,
        games,
      };
      latestArtworkReport = report;
      return { report, snapshot: await buildSnapshot() };
    },
    overrideArtworkSlotFile: async (gameId, slot) => {
      const current = await store.getState();
      const game = current.games.find((g) => g.id === gameId);
      if (!game) {
        throw new Error(`Game not found: ${gameId}`);
      }
      const picked = await dialog.showOpenDialog({
        title: `Select official ${slot} image for ${game.title}`,
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'ico'] }],
      });
      const chosenPath = picked.filePaths[0];
      if (picked.canceled || !chosenPath) {
        return null;
      }
      const artwork = await artworkService.overrideSlotFromFile(game, slot, chosenPath, Date.now());
      await store.updateGame(gameId, { artwork }, Date.now());
      const next = await store.getState();
      engine.setGames(next.games);
      return buildSnapshot();
    },
  });

  startPolling(activePollMs);
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });

  app.on('before-quit', (event) => {
    if (flushComplete) {
      return;
    }
    event.preventDefault();
    isQuitting = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    const ended = engine.flush(Date.now());
    void Promise.all([
      ended ? persistSession(ended) : Promise.resolve(),
      adapter.dispose?.() ?? Promise.resolve(),
    ]).finally(() => {
      flushComplete = true;
      app.quit();
    });
  });
}

void app.whenReady().then(bootstrap);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
