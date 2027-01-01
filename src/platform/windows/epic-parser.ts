import { isPlainObject } from '../../shared/ipc-contracts';
import type { DiscoveredGame } from '../../shared/types';

const NON_GAME_EPIC_CATEGORIES = new Set<string>([
  'engines',
  'plugins',
  'assets',
  'dlc',
  'addons',
  'tools',
  'mods',
  'editors',
  'samples',
  'soundtrack',
  'artbook',
]);

const NON_GAME_EPIC_TITLE_PATTERNS = [
  /^unreal engine\b/i,
  /^quixel bridge\b/i,
  /^twinmotion\b/i,
  /^realitycapture\b/i,
  /^epic online services\b/i,
  /^epic games launcher$/i,
  /^riot client$/i,
  /^wallpaper engine$/i,
  /^battle\.?net$/i,
  /^ubisoft connect$/i,
  /^ea app$/i,
  /^rockstar games launcher$/i,
  /^gog galaxy$/i,
  /^wargaming(?:\.net)? game center$/i,
  /\bsoundtrack$/i,
  /\bartbook$/i,
  /\b(mod kit|modkit|dedicated server|editor)$/i,
];

function readNonEmptyString(obj: Record<string, unknown>, key: string): string | null {
  const value = obj[key];
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isNonGameEpicCategory(rawCategories: unknown): boolean {
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) {
    return false;
  }
  const normalized = rawCategories
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim().toLowerCase());
  if (normalized.length === 0 || normalized.includes('games')) {
    return false;
  }
  return normalized.some((category) => NON_GAME_EPIC_CATEGORIES.has(category));
}

function joinWinPath(base: string, relativeExe: string): string {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanRel = relativeExe.replace(/^[\\/]+/, '').replaceAll('/', '\\');
  return `${cleanBase}\\${cleanRel}`;
}

/**
 * Pure parser turning an Epic Games `.item` JSON manifest into a `DiscoveredGame` (AC-10).
 * Skips malformed JSON, incomplete/non-executable installs, DLC add-ons, engines/tools,
 * and entries missing required fields.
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
  if (parsed['bIsIncompleteInstall'] === true || parsed['bIsExecutable'] === false) {
    return null;
  }

  const appName = readNonEmptyString(parsed, 'AppName');
  const displayName = readNonEmptyString(parsed, 'DisplayName');
  const installLocation = readNonEmptyString(parsed, 'InstallLocation');
  const launchExecutable = readNonEmptyString(parsed, 'LaunchExecutable');
  const mainGameAppName = readNonEmptyString(parsed, 'MainGameAppName');

  if (!appName || !displayName || !installLocation) {
    return null;
  }
  if (mainGameAppName && mainGameAppName !== appName) {
    return null;
  }
  if (isNonGameEpicCategory(parsed['AppCategories'])) {
    return null;
  }
  if (NON_GAME_EPIC_TITLE_PATTERNS.some((pattern) => pattern.test(displayName))) {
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
