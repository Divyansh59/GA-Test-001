import { isPlainObject } from '../../shared/ipc-contracts';
import type { DiscoveredGame, TrackerSnapshot } from '../../shared/types';

const NON_GAME_GOG_TITLE_PATTERNS = [
  /^gog galaxy$/i,
  /^riot client$/i,
  /^wallpaper engine$/i,
  /^battle\.?net$/i,
  /^ubisoft connect$/i,
  /^ea app$/i,
  /^epic games launcher$/i,
  /^rockstar games launcher$/i,
  /^wargaming(?:\.net)? game center$/i,
  /\bsoundtrack$/i,
  /\bartbook$/i,
  /\bbonus content\b/i,
  /\b(mod kit|modkit|sdk|redmod|toolset|level editor)$/i,
];

/**
 * Pure parser for read-only `reg.exe query HKLM\...\GOG.com\Games /s` output.
 * Extracts base GOG game entries only, excluding DLC subkeys (`dependsOn`) and bonus tools.
 */
export function parseGogRegistryOutput(stdout: string): DiscoveredGame[] {
  const games: DiscoveredGame[] = [];
  const blocks = stdout.split(/\r?\n(?=\s*HKEY_)/i);

  for (const block of blocks) {
    const readVal = (name: string): string | null => {
      const regex = new RegExp(`^\\s*${name}\\s+REG_(?:EXPAND_)?SZ\\s+(.+)$`, 'im');
      const match = regex.exec(block);
      return match?.[1]?.trim() ?? null;
    };

    const id = readVal('gameID');
    const title = readVal('gameName');
    const installDir = readVal('path');
    const exe = readVal('exe');
    const dependsOn = readVal('dependsOn');

    if (!id || !title || !installDir) {
      continue;
    }
    if (dependsOn && dependsOn.length > 0 && dependsOn !== id) {
      continue;
    }
    if (NON_GAME_GOG_TITLE_PATTERNS.some((pattern) => pattern.test(title))) {
      continue;
    }

    games.push({
      externalId: id,
      source: 'gog',
      title,
      installDir,
      executableHints: exe ? [exe] : [],
    });
  }

  return games;
}

const NON_GAME_XBOX_PATTERNS = [
  /claude/i,
  /anthropic/i,
  /chatgpt/i,
  /openai/i,
  /whatsapp/i,
  /spotify/i,
  /discord/i,
  /slack/i,
  /notion/i,
  /telegram/i,
  /copilot/i,
  /onedrive/i,
  /microsoft\.office|officehub/i,
  /msteams|microsoftteams|microsoft\.teams/i,
  /microsoft\.outlook|outlookforwindows/i,
  /skypeapp|microsoft\.skype/i,
  /windowsstore/i,
  /microsoftstore/i,
  /storepurchaseapp/i,
  /windowsterminal/i,
  /windowscalculator/i,
  /windowsnotepad/i,
  /windowsphotos/i,
  /windowscamera/i,
  /windowssoundrecorder/i,
  /windowsalarms/i,
  /windowsmaps/i,
  /screensketch/i,
  /snippingtool/i,
  /desktopappinstaller/i,
  /winget/i,
  /powertoys/i,
  /devhome/i,
  /xboxgamingoverlay/i,
  /xboxgameoverlay/i,
  /xboxidentityprovider/i,
  /xboxspeechtotextoverlay/i,
  /xbox\.tcui/i,
  /xboxapp/i,
  /xboxpcapp/i,
  /xboxlive/i,
  /gamingapp/i,
  /gamingservices/i,
  /microsoftedge/i,
  /microsoft\.paint/i,
  /\bmspaint\b/i,
  /\bpaint\s*3d\b/i,
  /clipchamp/i,
  /microsoftstickynotes/i,
  /microsoft\.whiteboard/i,
  /quickassist/i,
  /powerautomate/i,
  /phonelink|microsoft\.yourphone/i,
  /microsoft\.gethelp/i,
  /microsoft\.getstarted/i,
  /windowsfeedbackhub/i,
  /microsoft\.people/i,
  /microsoft\.wallet/i,
  /microsoft\.family|familyoptions|familysafety/i,
  /microsoft\.defender|windowsdefender|sechealthui/i,
  /bingweather|bingnews|bingfinance|bingsports|bingsearch/i,
  /zunemusic|zunevideo/i,
  /vclibs|dotnet|directxruntime|windowsappruntime/i,
  /heifimageextension|hevcvideoextension|vp9videoextensions|av1videoextension|webpimageextension|mpeg2videoextension|rawimageextension/i,
  /netflix|primevideo|disneyplus|hulu|youtube|twitch|plex/i,
  /adobe|figma|canva|visualstudiocode|vscode/i,
  /nvidiacorp|nvidiacontrolpanel|nvidiabroadcast/i,
  /advancedmicrodevices|amdsoftware|amdradeon/i,
  /intelgraphics|intelcorporation/i,
  /realteksemiconductor|realtekaudio/i,
  /dolbyaccess|dolbylaboratories/i,
  /razersynapse|razercentral|logitechg|corsairicue|armourycrate/i,
  /riot\s*client|riotclientservices/i,
  /wallpaper\s*engine/i,
  /battle\.?net|blizzardapp/i,
  /ubisoft\s*connect|uplay/i,
  /epic\s*games\s*launcher/i,
  /rockstar\s*games\s*launcher/i,
  /ea\s*app|electronicarts\.ead/i,
  /gog\s*galaxy/i,
  /wargaming(?:\.net)?\s*game\s*center/i,
];

function joinSafeRelativeExe(baseDir: string, rawExe: unknown): string[] {
  if (typeof rawExe !== 'string') {
    return [];
  }
  const trimmed = rawExe.trim().replaceAll('/', '\\');
  if (
    trimmed.length === 0 ||
    !trimmed.toLowerCase().endsWith('.exe') ||
    trimmed.startsWith('\\') ||
    /^[a-zA-Z]:/.test(trimmed) ||
    trimmed.split('\\').some((seg) => seg === '..')
  ) {
    return [];
  }
  const cleanBase = baseDir.replace(/[\\/]+$/, '');
  return [`${cleanBase}\\${trimmed}`];
}

function isValidXboxGame(item: Record<string, unknown>, packageFamilyName: string, name: string, installDir: string): boolean {
  if (
    item['IsFramework'] === true ||
    item['IsResourcePackage'] === true ||
    item['IsBundle'] === true ||
    item['NonRemovable'] === true
  ) {
    return false;
  }
  const signatureKind = typeof item['SignatureKind'] === 'string' ? item['SignatureKind'].trim().toLowerCase() : '';
  if (signatureKind === 'system') {
    return false;
  }

  const combined = `${packageFamilyName} ${name}`;
  if (NON_GAME_XBOX_PATTERNS.some((pattern) => pattern.test(combined))) {
    return false;
  }

  const hasGameConfig = item['HasGameConfig'];
  const hasAppxGameMarker = item['HasAppxGameMarker'] === true;
  if (hasGameConfig === true || hasAppxGameMarker) {
    return true;
  }
  if (hasGameConfig === false) {
    return false;
  }

  // Backward-compatible fallback only when HasGameConfig is absent (undefined).
  const normalizedDir = installDir.replaceAll('/', '\\').toLowerCase();
  return normalizedDir.includes('\\xboxgames\\');
}

/**
 * Pure parser for JSON output from static PowerShell Xbox `Get-AppxPackage` query.
 * Handles single-object or array JSON emitted by Windows PowerShell `ConvertTo-Json`.
 * Excludes non-game MSIX/Store/system desktop apps and extracts safe executable hints when present.
 */
export function parseXboxAppxJson(stdout: string): DiscoveredGame[] {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }

  const items = Array.isArray(parsed) ? parsed : [parsed];
  const games: DiscoveredGame[] = [];

  for (const item of items) {
    if (!isPlainObject(item)) {
      continue;
    }
    const id = typeof item['PackageFamilyName'] === 'string' ? item['PackageFamilyName'].trim() : '';
    const title = typeof item['Name'] === 'string' ? item['Name'].trim() : '';
    const installDir = typeof item['InstallLocation'] === 'string' ? item['InstallLocation'].trim() : '';
    if (!id || !title || !installDir || !isValidXboxGame(item, id, title, installDir)) {
      continue;
    }
    const gameConfigDir =
      typeof item['GameConfigDir'] === 'string' && item['GameConfigDir'].trim().length > 0
        ? item['GameConfigDir'].trim()
        : installDir;
    games.push({
      externalId: id,
      source: 'xbox',
      title,
      installDir,
      executableHints: joinSafeRelativeExe(gameConfigDir, item['Executable']),
    });
  }

  return games;
}

/** Safely parses a single JSON line emitted by the persistent Win32 tracker worker. */
export function parseWin32SnapshotLine(
  line: string,
  timestampMs: number,
  isTrackingPaused: boolean,
): TrackerSnapshot {
  const fallback: TrackerSnapshot = {
    timestampMs,
    foregroundExePath: null,
    foregroundProcessName: null,
    foregroundWindowTitle: null,
    idleDurationMs: 0,
    isTrackingPaused,
  };
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return fallback;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!isPlainObject(parsed)) {
      return fallback;
    }
    const exe = typeof parsed['exe'] === 'string' && parsed['exe'].trim().length > 0 ? parsed['exe'].trim() : null;
    const name = typeof parsed['name'] === 'string' && parsed['name'].trim().length > 0 ? parsed['name'].trim() : null;
    const title = typeof parsed['title'] === 'string' && parsed['title'].trim().length > 0 ? parsed['title'].trim() : null;
    const rawIdle = parsed['idleMs'];
    const idleMs = typeof rawIdle === 'number' && Number.isFinite(rawIdle) && rawIdle >= 0 ? rawIdle : 0;

    return {
      timestampMs,
      foregroundExePath: exe,
      foregroundProcessName: name,
      foregroundWindowTitle: title,
      idleDurationMs: idleMs,
      isTrackingPaused,
    };
  } catch {
    return fallback;
  }
}
