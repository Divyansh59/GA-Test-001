import { app, BrowserWindow, ipcMain, session } from 'electron';
import path from 'node:path';
import type { AppInfo } from '../shared/types';
import { registerIpcHandlers } from './ipc-handlers';

/**
 * HUMAN-ONLY ZONE: Electron main process security boundary.
 * Forbidden: nodeIntegration: true, contextIsolation: false, sandbox: false, webSecurity: false.
 */
const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

let mainWindow: BrowserWindow | null = null;

function buildAppInfo(): AppInfo {
  return {
    name: 'Playlog',
    version: app.getVersion(),
    platform: process.platform,
    adapterMode: process.platform === 'win32' ? 'windows-live' : 'demo',
  };
}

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
  const window = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0E1013',
    title: 'Playlog',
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

void app.whenReady().then(() => {
  applySecurityHeaders();
  registerIpcHandlers(ipcMain, { getAppInfo: buildAppInfo });
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
