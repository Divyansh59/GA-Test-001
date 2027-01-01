import { isPlainObject } from '../../shared/ipc-contracts';
import type { DiscoveredGame, TrackerSnapshot } from '../../shared/types';

/**
 * Pure parser for read-only `reg.exe query HKLM\...\GOG.com\Games /s` output.
 * Extracts GOG game entries without crashing on unexpected lines.
 */
export function parseGogRegistryOutput(stdout: string): DiscoveredGame[] {
  const games: DiscoveredGame[] = [];
  const blocks = stdout.split(/\r?\n(?=\s*HKEY_)/i);

  for (const block of blocks) {
    const readVal = (name: string): string | null => {
      const regex = new RegExp(`^\\s*${name}\\s+REG_SZ\\s+(.+)$`, 'im');
      const match = regex.exec(block);
      return match?.[1]?.trim() ?? null;
    };

    const id = readVal('gameID');
    const title = readVal('gameName');
    const installDir = readVal('path');
    const exe = readVal('exe');

    if (id && title && installDir) {
      games.push({
        externalId: id,
        source: 'gog',
        title,
        installDir,
        executableHints: exe ? [exe] : [],
      });
    }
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
  /office/i,
  /teams/i,
  /windowsstore/i,
  /windowsterminal/i,
  /windowscalculator/i,
  /windowsnotepad/i,
  /windowsphotos/i,
  /windowscamera/i,
  /windowssoundrecorder/i,
  /screensketch/i,
  /snippingtool/i,
  /desktopappinstaller/i,
  /xboxgamingoverlay/i,
  /xboxidentityprovider/i,
  /xboxspeechtotextoverlay/i,
  /gamingapp/i,
  /microsoftedge/i,
  /paint$/i,
];

function isValidXboxGame(packageFamilyName: string, name: string, installDir: string, hasGameConfig: boolean): boolean {
  const combined = `${packageFamilyName} ${name}`;
  if (NON_GAME_XBOX_PATTERNS.some((pattern) => pattern.test(combined))) {
    return false;
  }
  const normalizedDir = installDir.replaceAll('/', '\\').toLowerCase();
  return hasGameConfig || normalizedDir.includes('\\xboxgames\\');
}

/**
 * Pure parser for JSON output from static PowerShell Xbox `Get-AppxPackage` query.
 * Handles single-object or array JSON emitted by Windows PowerShell `ConvertTo-Json`.
 * Excludes non-game MSIX/Store desktop apps (e.g. Claude, Spotify, Calculator).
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
    const hasGameConfig = item['HasGameConfig'] === true;
    if (id && title && installDir && isValidXboxGame(id, title, installDir, hasGameConfig)) {
      games.push({
        externalId: id,
        source: 'xbox',
        title,
        installDir,
        executableHints: [],
      });
    }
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
