import type { DiscoveredGame } from '../../shared/types';

/** Known Steam non-game utility AppIDs excluded from library discovery (AC-10). */
const IGNORED_STEAM_APP_IDS = new Set<string>([
  '228980', // Steamworks Common Redistributables
  '1070560', // Steam Linux Runtime
  '1391110', // Steam Linux Runtime - Soldier
  '1628350', // Steam Linux Runtime - Sniper
  '250820', // SteamVR
]);

const IGNORED_TITLE_PATTERNS = [
  /steamworks common redistributables/i,
  /^proton\s+/i,
  /^steam linux runtime/i,
  /\bsoundtrack$/i,
];

function unescapeVdf(raw: string): string {
  return raw.replaceAll('\\\\', '\\').replaceAll('\\"', '"').trim();
}

function joinWinPath(base: string, ...parts: string[]): string {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanParts = parts.map((p) => p.replace(/^[\\/]+|[\\/]+$/g, '')).filter((p) => p.length > 0);
  return [cleanBase, ...cleanParts].join('\\');
}

/**
 * Pure parser extracting unique Steam library paths from `libraryfolders.vdf` (AC-10).
 * Never throws on malformed or truncated input.
 */
export function parseSteamLibraryFolders(vdfContent: string): string[] {
  const paths = new Set<string>();
  const pattern = /"path"\s+"((?:\\.|[^"\\])*)"/gi;
  let match = pattern.exec(vdfContent);
  while (match !== null) {
    const rawPath = match[1];
    if (rawPath) {
      const value = unescapeVdf(rawPath);
      if (value.length > 0) {
        paths.add(value);
      }
    }
    match = pattern.exec(vdfContent);
  }
  return [...paths];
}

function readAcfField(acfContent: string, key: string): string | null {
  const regex = new RegExp(`"${key}"\\s+"((?:\\\\.|[^"\\\\])*)"`, 'i');
  const match = regex.exec(acfContent);
  const value = match?.[1];
  return value ? unescapeVdf(value) : null;
}

/**
 * Pure parser turning a Steam `appmanifest_*.acf` file into a normalized `DiscoveredGame` (AC-10).
 * Returns `null` for malformed manifests or excluded redistributable/runtime entries.
 */
export function parseSteamAppManifest(acfContent: string, libraryPath: string): DiscoveredGame | null {
  if (!acfContent.includes('"AppState"')) {
    return null;
  }
  const appId = readAcfField(acfContent, 'appid');
  const name = readAcfField(acfContent, 'name');
  const installDirName = readAcfField(acfContent, 'installdir');

  if (!appId || !/^\d+$/.test(appId) || !name || !installDirName) {
    return null;
  }
  if (IGNORED_STEAM_APP_IDS.has(appId)) {
    return null;
  }
  if (IGNORED_TITLE_PATTERNS.some((pattern) => pattern.test(name))) {
    return null;
  }

  return {
    externalId: appId,
    source: 'steam',
    title: name,
    installDir: joinWinPath(libraryPath, 'steamapps', 'common', installDirName),
    executableHints: [],
  };
}
