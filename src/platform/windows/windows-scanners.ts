import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { DiscoveredGame } from '../../shared/types';
import type { LibraryScannerAdapter } from '../interfaces';
import { parseEpicManifest } from './epic-parser';
import { parseGogRegistryOutput, parseXboxAppxJson } from './launcher-parser';
import { parseSteamAppManifest, parseSteamLibraryFolders, parseSteamRegistryPath } from './steam-parser';

const execFileAsync = promisify(execFile);

/**
 * HUMAN-ONLY ZONE: Read-only Windows installed game scanners.
 * All external invocations use static argv arrays (zero string interpolation) with bounded timeouts.
 */
const STATIC_XBOX_COMMAND =
  "Get-AppxPackage -PackageTypeFilter Main -ErrorAction SilentlyContinue | Where-Object { $_.InstallLocation -and (-not $_.IsFramework) -and (-not $_.IsResourcePackage) -and (-not $_.IsBundle) -and (-not $_.NonRemovable) -and ($_.SignatureKind -ne 'System') } | ForEach-Object { $loc = $_.InstallLocation; $cfgRoot = Join-Path $loc 'MicrosoftGame.config'; $cfgContent = Join-Path $loc 'Content\\MicrosoftGame.config'; $cfgPath = $null; if (Test-Path -LiteralPath $cfgRoot -ErrorAction SilentlyContinue) { $cfgPath = $cfgRoot } elseif (Test-Path -LiteralPath $cfgContent -ErrorAction SilentlyContinue) { $cfgPath = $cfgContent }; $hasGameConfig = $false; $hasAppxGame = $false; $displayName = $null; $exeRel = $null; if ($cfgPath) { $raw = Get-Content -LiteralPath $cfgPath -Raw -ErrorAction SilentlyContinue; if ($raw -and ($raw -match '<Game[\\s>]')) { $hasGameConfig = $true; if ($raw -match 'DefaultDisplayName\\s*=\\s*\"([^\"]+)\"') { $cand = $Matches[1].Trim(); if ($cand -and ($cand -notmatch '^ms-resource:')) { $displayName = $cand } }; if ($raw -match '<Executable[^>]*\\bName\\s*=\\s*\"([^\"]+)\"') { $exeRel = $Matches[1].Trim() } } }; if (-not $hasGameConfig) { $appx = Join-Path $loc 'AppxManifest.xml'; if (Test-Path -LiteralPath $appx -ErrorAction SilentlyContinue) { $appxRaw = Get-Content -LiteralPath $appx -Raw -ErrorAction SilentlyContinue; if ($appxRaw -and (($appxRaw -match 'Category\\s*=\\s*\"games\"') -or ($appxRaw -match 'Name\\s*=\\s*\"com\\.microsoft\\.windows\\.game\"'))) { $hasAppxGame = $true } } }; if ($hasGameConfig -or $hasAppxGame) { $cfgDir = if ($cfgPath) { Split-Path -Parent $cfgPath } else { $loc }; [pscustomobject]@{ PackageFamilyName = $_.PackageFamilyName; Name = if ($displayName) { $displayName } else { $_.Name }; InstallLocation = $loc; HasGameConfig = $hasGameConfig; HasAppxGameMarker = $hasAppxGame; GameConfigDir = $cfgDir; Executable = $exeRel; IsFramework = [bool]$_.IsFramework; IsResourcePackage = [bool]$_.IsResourcePackage; IsBundle = [bool]$_.IsBundle; NonRemovable = [bool]$_.NonRemovable; SignatureKind = \"$($_.SignatureKind)\" } } } | ConvertTo-Json -Compress";

async function findSteamRoot(): Promise<string> {
  const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const fallback = path.win32.join(programFilesX86, 'Steam');
  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', 'HKCU\\SOFTWARE\\Valve\\Steam', '/v', 'SteamPath'],
      { timeout: 3_000, windowsHide: true, maxBuffer: 65_536 },
    );
    return parseSteamRegistryPath(stdout) ?? fallback;
  } catch {
    return fallback;
  }
}

async function scanSteamGames(): Promise<DiscoveredGame[]> {
  const steamRoot = await findSteamRoot();
  const libraryPaths = new Set<string>([steamRoot]);

  try {
    const vdfPath = path.win32.join(steamRoot, 'steamapps', 'libraryfolders.vdf');
    const vdfText = await readFile(vdfPath, 'utf8');
    for (const found of parseSteamLibraryFolders(vdfText)) {
      libraryPaths.add(found);
    }
  } catch {
    // Steam may not be installed; continue scanning other launchers.
  }

  const results = new Map<string, DiscoveredGame>();
  for (const libPath of libraryPaths) {
    const steamAppsDir = path.win32.join(libPath, 'steamapps');
    let entries: string[];
    try {
      entries = await readdir(steamAppsDir);
    } catch {
      continue;
    }
    for (const file of entries) {
      if (!file.toLowerCase().startsWith('appmanifest_') || !file.toLowerCase().endsWith('.acf')) {
        continue;
      }
      try {
        const acfText = await readFile(path.win32.join(steamAppsDir, file), 'utf8');
        const parsed = parseSteamAppManifest(acfText, libPath);
        if (parsed) {
          results.set(`${parsed.source}:${parsed.externalId}`, parsed);
        }
      } catch {
        // Skip unreadable individual manifests without failing the full scan.
      }
    }
  }

  return [...results.values()];
}

async function scanEpicGames(): Promise<DiscoveredGame[]> {
  const programData = process.env['ProgramData'] ?? 'C:\\ProgramData';
  const manifestsDir = path.win32.join(programData, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  let entries: string[];
  try {
    entries = await readdir(manifestsDir);
  } catch {
    return [];
  }

  const games: DiscoveredGame[] = [];
  for (const file of entries) {
    if (!file.toLowerCase().endsWith('.item')) {
      continue;
    }
    try {
      const jsonText = await readFile(path.win32.join(manifestsDir, file), 'utf8');
      const parsed = parseEpicManifest(jsonText);
      if (parsed) {
        games.push(parsed);
      }
    } catch {
      // Skip unreadable manifests.
    }
  }
  return games;
}

async function scanGogGames(): Promise<DiscoveredGame[]> {
  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games', '/s'],
      { timeout: 5_000, windowsHide: true, maxBuffer: 1_048_576 },
    );
    return parseGogRegistryOutput(stdout);
  } catch {
    return [];
  }
}

async function scanXboxGames(): Promise<DiscoveredGame[]> {
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', STATIC_XBOX_COMMAND],
      { timeout: 12_000, windowsHide: true, maxBuffer: 1_048_576 },
    );
    return parseXboxAppxJson(stdout);
  } catch {
    return [];
  }
}

/**
 * Aggregated read-only Windows game scanner (Steam, Epic, GOG, Xbox).
 * Runs all independent launcher scans in parallel and deduplicates by `source:externalId`.
 */
export class WindowsLibraryScanner implements LibraryScannerAdapter {
  async scanInstalledGames(): Promise<DiscoveredGame[]> {
    const [steam, epic, gog, xbox] = await Promise.all([
      scanSteamGames(),
      scanEpicGames(),
      scanGogGames(),
      scanXboxGames(),
    ]);
    const deduped = new Map<string, DiscoveredGame>();
    for (const game of [...steam, ...epic, ...gog, ...xbox]) {
      deduped.set(`${game.source}:${game.externalId}`, game);
    }
    return [...deduped.values()];
  }
}
