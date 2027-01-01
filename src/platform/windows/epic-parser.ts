import { isPlainObject } from '../../shared/ipc-contracts';
import type { DiscoveredGame } from '../../shared/types';

function readNonEmptyString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function joinWinPath(base: string, relativeExe: string): string {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanRel = relativeExe.replace(/^[\\/]+/, '').replaceAll('/', '\\');
  return `${cleanBase}\\${cleanRel}`;
}

/**
 * Pure parser turning an Epic Games `.item` JSON manifest into a `DiscoveredGame` (AC-10).
 * Skips malformed JSON, incomplete installs, and entries missing required fields.
 */
export function parseEpicManifest(jsonText: string): DiscoveredGame | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) {
    return null;
  }
  if (parsed['bIsIncompleteInstall'] === true) {
    return null;
  }

  const appName = readNonEmptyString(parsed, 'AppName');
  const displayName = readNonEmptyString(parsed, 'DisplayName');
  const installLocation = readNonEmptyString(parsed, 'InstallLocation');
  const launchExecutable = readNonEmptyString(parsed, 'LaunchExecutable');

  if (!appName || !displayName || !installLocation) {
    return null;
  }

  return {
    externalId: appName,
    source: 'epic',
    title: displayName,
    installDir: installLocation,
    executableHints: launchExecutable ? [joinWinPath(installLocation, launchExecutable)] : [],
  };
}
