import { app, BrowserWindow, ipcMain, Menu, session } from 'electron';
import path from 'node:path';
import { TrackerEngine } from '../core';
import {
  DemoLibraryScanner,
  DemoTrackerAdapter,
  Win32TrackerAdapter,
  WindowsLibraryScanner,
  type LibraryScannerAdapter,
  type TrackerAdapter,
} from '../platform';
import type { IpcStateSnapshot } from '../shared/ipc-contracts';
import type { AppInfo } from '../shared/types';
import { JsonFileStore } from '../storage';
import { registerIpcHandlers } from './ipc-handlers';

/**
 * HUMAN-ONLY ZONE: Electron main process security boundary & OS lifecycle wiring.
 * Forbidden: nodeIntegration: true, contextIsolation: false, sandbox: false, webSecurity: false.
 */
const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

let mainWindow: BrowserWindow | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let isTickInFlight = false;
let isTrackingPaused = false;
let isQuitting = false;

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

function createMainWindow(): BrowserWindow {
  Menu.setApplicationMenu(null);

  const window = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0B0D12',
    title: 'PlayLog',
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

  const dataPath = path.join(app.getPath('userData'), 'playlog-data.json');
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
    name: 'Playlog',
    version: app.getVersion(),
    platform: process.platform,
    adapterMode: adapter.mode,
  });

  applySecurityHeaders();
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
