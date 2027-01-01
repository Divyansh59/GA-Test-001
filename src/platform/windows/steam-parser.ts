import type { DiscoveredGame } from '../../shared/types';

/** Steam AppState `StateFlags` bit indicating the app is fully installed. */
const STEAM_STATE_FULLY_INSTALLED = 4;

/** Known Steam non-game utility, runtime, SDK, and software AppIDs excluded from discovery (AC-10). */
const IGNORED_STEAM_APP_IDS = new Set<string>([
  '228980', // Steamworks Common Redistributables
  '1070560', // Steam Linux Runtime 1.0 (Scout)
  '1391110', // Steam Linux Runtime 2.0 (Soldier)
  '1628350', // Steam Linux Runtime 3.0 (Sniper)
  '250820', // SteamVR
  '431960', // Wallpaper Engine
  '993090', // Lossless Scaling
  '223850', // 3DMark
  '365670', // Blender
  '404790', // Godot Engine
  '1905180', // OBS Studio
  '629520', // Soundpad
  '382110', // Virtual Desktop
  '388080', // Borderless Gaming
  '243730', // Source SDK Base 2013 Singleplayer
  '243750', // Source SDK Base 2013 Multiplayer
]);

const IGNORED_TITLE_PATTERNS = [
  /steamworks common redistributables/i,
  /^proton\s+/i,
  /^steam linux runtime/i,
  /^steamvr\b/i,
  /^wallpaper engine$/i,
  /^lossless scaling$/i,
  /^3dmark\b/i,
  /^obs studio$/i,
  /^blender$/i,
  /^godot engine$/i,
  /^soundpad$/i,
  /^borderless gaming$/i,
  /^virtual desktop$/i,
  /^riot client$/i,
  /^battle\.?net$/i,
  /^ubisoft connect$/i,
  /^ea app$/i,
  /^epic games launcher$/i,
  /^rockstar games launcher$/i,
  /^gog galaxy$/i,
  /^wargaming(?:\.net)? game center$/i,
  /\bsoundtrack$/i,
  /\boriginal soundtrack\b/i,
  /\bost$/i,
  /\bdedicated server$/i,
  /\b(sdk|authoring tools|mod kit|modkit|dev kit|development kit|level editor|creation kit|benchmark)$/i,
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
 * Pure parser extracting Steam's install directory from `reg.exe query HKCU\SOFTWARE\Valve\Steam /v SteamPath`.
 * Normalizes forward slashes to Windows backslashes and returns `null` if absent or malformed.
 */
export function parseSteamRegistryPath(stdout: string): string | null {
  const match = /^\s*SteamPath\s+REG_(?:EXPAND_)?SZ\s+(.+)$/im.exec(stdout);
  const raw = match?.[1]?.trim();
  if (!raw || raw.length === 0) {
    return null;
  }
  return raw.replaceAll('/', '\\').replace(/\\+$/, '');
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
 * Returns `null` for malformed manifests, incomplete/uninstalled entries (`StateFlags`), or
 * excluded redistributable/runtime/utility/software entries.
 */
export function parseSteamAppManifest(acfContent: string, libraryPath: string): DiscoveredGame | null {
  if (!acfContent.includes('"AppState"')) {
    return null;
  }
  const appId = readAcfField(acfContent, 'appid');
  const name = readAcfField(acfContent, 'name');
  const installDirName = readAcfField(acfContent, 'installdir');
  const stateFlagsRaw = readAcfField(acfContent, 'StateFlags');

  if (!appId || !/^\d+$/.test(appId) || !name || !installDirName) {
    return null;
  }
  if (stateFlagsRaw !== null && /^\d+$/.test(stateFlagsRaw)) {
    const stateFlags = Number(stateFlagsRaw);
    if ((stateFlags & STEAM_STATE_FULLY_INSTALLED) !== STEAM_STATE_FULLY_INSTALLED) {
      return null;
    }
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
