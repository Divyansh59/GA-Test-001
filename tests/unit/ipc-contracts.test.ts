import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertBoundedString,
  assertFiniteNumberInRange,
  IPC_CHANNELS,
  isAllowedIpcChannel,
  isPlainObject,
} from '../../src/shared/ipc-contracts';

describe('IPC contracts and validators', () => {
  it('allows only declared IPC channels', () => {
    for (const channel of Object.values(IPC_CHANNELS)) {
      expect(isAllowedIpcChannel(channel)).toBe(true);
    }
    expect(isAllowedIpcChannel('playlog:shell:exec')).toBe(false);
    expect(isAllowedIpcChannel('')).toBe(false);
  });

  it('keeps preload channel literals aligned with IPC_CHANNELS', () => {
    const preloadSource = readFileSync(resolve('src/main/preload.ts'), 'utf8');
    const invoked = Array.from(preloadSource.matchAll(/ipcRenderer\.invoke\('([^']+)'\)/g), (m) => m[1]);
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
    expect(() => assertFiniteNumberInRange(Number.POSITIVE_INFINITY, 0, 10, 'value')).toThrow(TypeError);
    expect(() => assertFiniteNumberInRange(-1, 0, 10, 'value')).toThrow(RangeError);
    expect(() => assertFiniteNumberInRange(11, 0, 10, 'value')).toThrow(RangeError);
  });
});
