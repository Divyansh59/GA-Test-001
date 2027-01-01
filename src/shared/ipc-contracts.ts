import type { AppInfo } from './types';

/**
 * Allow-listed IPC channel names.
 * HUMAN-ONLY ZONE: Any new channel must be declared here and validated in src/main/ipc-handlers.ts.
 */
export const IPC_CHANNELS = {
  APP_GET_INFO: 'playlog:app:get-info',
  APP_PING: 'playlog:app:ping',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

/** Minimal typed bridge exposed to the sandboxed renderer as window.playlogApi. */
export interface PlaylogApi {
  getAppInfo: () => Promise<AppInfo>;
  ping: () => Promise<'pong'>;
}

/** Runtime guard checking whether an unknown value is a plain object record. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Runtime validator ensuring an IPC string argument is non-empty and bounded. */
export function assertBoundedString(value: unknown, maxLength: number, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new TypeError(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw new RangeError(`${fieldName} length must be between 1 and ${maxLength}`);
  }
  return trimmed;
}

/** Runtime validator ensuring an IPC numeric argument is finite and within [min, max]. */
export function assertFiniteNumberInRange(
  value: unknown,
  min: number,
  max: number,
  fieldName: string,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${fieldName} must be a finite number`);
  }
  if (value < min || value > max) {
    throw new RangeError(`${fieldName} must be between ${min} and ${max}`);
  }
  return value;
}

/** Type guard verifying an IPC channel string is in the explicit allow-list. */
export function isAllowedIpcChannel(channel: string): channel is IpcChannel {
  return (Object.values(IPC_CHANNELS) as string[]).includes(channel);
}
