import type { IpcMain } from 'electron';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { registerIpcHandlers, type IpcHandlerDeps } from '../../src/main/ipc-handlers';
import {
  assertBoundedString,
  assertFiniteNumberInRange,
  IPC_CHANNELS,
  isAllowedIpcChannel,
  isPlainObject,
  type IpcStateSnapshot,
} from '../../src/shared/ipc-contracts';
import { createEmptyDatabase } from '../../src/storage/migrations';

function makeSnapshot(): IpcStateSnapshot {
  return {
    database: createEmptyDatabase(),
    tracker: { state: 'stopped', activeGame: null, activeSession: null },
    adapterMode: 'demo',
    isTrackingPaused: false,
  };
}

describe('IPC contracts and validators', () => {
  it('allows only declared IPC channels', () => {
    for (const channel of Object.values(IPC_CHANNELS)) {
      expect(isAllowedIpcChannel(channel)).toBe(true);
    }
    expect(isAllowedIpcChannel('playshelf:shell:exec')).toBe(false);
    expect(isAllowedIpcChannel('')).toBe(false);
  });

  it('keeps preload channel literals aligned with IPC_CHANNELS', () => {
    const preloadSource = readFileSync(resolve('src/main/preload.ts'), 'utf8');
    const invoked = Array.from(
      preloadSource.matchAll(/ipcRenderer\.invoke\('([^']+)'/g),
      (m) => m[1],
    );
    expect(invoked.sort()).toEqual(Object.values(IPC_CHANNELS).sort());
  });

  it('validates plain objects strictly', () => {
    expect(isPlainObject({ ok: true })).toBe(true);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject('text')).toBe(false);
  });

  it('validates bounded strings', () => {
    expect(assertBoundedString('  Hades II  ', 64, 'title')).toBe('Hades II');
    expect(() => assertBoundedString(42, 64, 'title')).toThrow(TypeError);
    expect(() => assertBoundedString('   ', 64, 'title')).toThrow(RangeError);
    expect(() => assertBoundedString('x'.repeat(65), 64, 'title')).toThrow(RangeError);
  });

  it('validates finite numeric ranges', () => {
    expect(assertFiniteNumberInRange(300_000, 60_000, 1_800_000, 'idleThresholdMs')).toBe(300_000);
    expect(() => assertFiniteNumberInRange(Number.NaN, 0, 10, 'value')).toThrow(TypeError);
    expect(() => assertFiniteNumberInRange(Number.POSITIVE_INFINITY, 0, 10, 'value')).toThrow(
      TypeError,
    );
    expect(() => assertFiniteNumberInRange(-1, 0, 10, 'value')).toThrow(RangeError);
    expect(() => assertFiniteNumberInRange(11, 0, 10, 'value')).toThrow(RangeError);
  });

  it('validates IPC payloads at the main-process handler boundary', async () => {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const fakeIpcMain = {
      handle: (channel: string, handler: (...args: unknown[]) => unknown) => {
        handlers.set(channel, handler);
      },
    } as unknown as IpcMain;

    const snap = makeSnapshot();
    const deps: IpcHandlerDeps = {
      getAppInfo: () => ({ name: 'PlayShelf', version: '0.1.0', platform: 'win32', adapterMode: 'demo' }),
      getState: vi.fn(() => Promise.resolve(snap)),
      togglePauseTracking: vi.fn(() => Promise.resolve(snap)),
      rescanLibrary: vi.fn(() => Promise.resolve({ scannedCount: 0, snapshot: snap })),
      addCustomGame: vi.fn(() => Promise.resolve(snap)),
      updateGame: vi.fn(() => Promise.resolve(snap)),
      removeGame: vi.fn(() => Promise.resolve(snap)),
      deleteSession: vi.fn(() => Promise.resolve(snap)),
      updateSettings: vi.fn(() => Promise.resolve(snap)),
      exportData: vi.fn(() => Promise.resolve('{}')),
      clearAllData: vi.fn(() => Promise.resolve(snap)),
      minimizeWindow: vi.fn(),
      toggleMaximizeWindow: vi.fn(() => true),
      closeWindow: vi.fn(),
      isWindowMaximized: vi.fn(() => false),
      scanAllArtwork: vi.fn(() =>
        Promise.resolve({
          report: {
            generatedAtMs: 0,
            totalGames: 0,
            completeCount: 0,
            partialCount: 0,
            missingCount: 0,
            games: [],
          },
          snapshot: snap,
        }),
      ),
      getArtworkReport: vi.fn(() => Promise.resolve(null)),
      setManualArtworkMatch: vi.fn(() =>
        Promise.resolve({
          report: {
            generatedAtMs: 0,
            totalGames: 0,
            completeCount: 0,
            partialCount: 0,
            missingCount: 0,
            games: [],
          },
          snapshot: snap,
        }),
      ),
      overrideArtworkSlotFile: vi.fn(() => Promise.resolve(snap)),
    };

    registerIpcHandlers(fakeIpcMain, deps);
    expect(handlers.size).toBe(Object.values(IPC_CHANNELS).length);

    expect(handlers.get(IPC_CHANNELS.APP_PING)?.({})).toBe('pong');
    await handlers.get(IPC_CHANNELS.LIBRARY_ADD_CUSTOM)?.({}, '  Factorio  ', ' C:\\factorio.exe ');
    expect(deps.addCustomGame).toHaveBeenCalledWith('Factorio', 'C:\\factorio.exe');

    expect(() => handlers.get(IPC_CHANNELS.GAME_UPDATE)?.({}, 'g1', 'not-an-object')).toThrow(TypeError);
    expect(() => handlers.get(IPC_CHANNELS.GAME_UPDATE)?.({}, 'g1', { excluded: 'yes' })).toThrow(TypeError);
    expect(() => handlers.get(IPC_CHANNELS.SETTINGS_UPDATE)?.({}, { adapterMode: 'shell' })).toThrow(TypeError);
    expect(() => handlers.get(IPC_CHANNELS.DATA_EXPORT)?.({}, 'xml')).toThrow(TypeError);
    expect(() => handlers.get(IPC_CHANNELS.ARTWORK_SCAN_ALL)?.({}, 'yes')).toThrow(TypeError);
    expect(() =>
      handlers.get(IPC_CHANNELS.ARTWORK_SET_MANUAL_MATCH)?.({}, 'g1', 'malicious', '123'),
    ).toThrow(TypeError);
    expect(() => handlers.get(IPC_CHANNELS.ARTWORK_OVERRIDE_LOCAL_FILE)?.({}, 'g1', 'banner')).toThrow(
      TypeError,
    );

    await handlers.get(IPC_CHANNELS.GAME_UPDATE)?.({}, 'g1', {
      idleThresholdOverrideMs: null,
      notes: 'ok',
      tags: ['rpg'],
    });
    await handlers.get(IPC_CHANNELS.SETTINGS_UPDATE)?.({}, { idleThresholdMs: 120_000, adapterMode: 'auto' });
    await handlers.get(IPC_CHANNELS.ARTWORK_SCAN_ALL)?.({}, true);
    await handlers.get(IPC_CHANNELS.ARTWORK_SET_MANUAL_MATCH)?.({}, 'g1', 'steam', '1145350');
    await handlers.get(IPC_CHANNELS.ARTWORK_OVERRIDE_LOCAL_FILE)?.({}, 'g1', 'cover');
    expect(deps.setManualArtworkMatch).toHaveBeenCalledWith('g1', 'steam', '1145350');
    expect(deps.overrideArtworkSlotFile).toHaveBeenCalledWith('g1', 'cover');
    expect(await handlers.get(IPC_CHANNELS.DATA_EXPORT)?.({}, 'json')).toBe('{}');
  });
});
