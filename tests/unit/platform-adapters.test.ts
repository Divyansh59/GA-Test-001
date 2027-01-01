import { describe, expect, it } from 'vitest';
import {
  DEMO_DISCOVERED_GAMES,
  DemoLibraryScanner,
  DemoTrackerAdapter,
  parseEpicManifest,
  parseGogRegistryOutput,
  parseSteamAppManifest,
  parseSteamLibraryFolders,
  parseWin32SnapshotLine,
  parseXboxAppxJson,
} from '../../src/platform';

describe('Steam parsers (UNIT-10, AC-10)', () => {
  it('extracts unique library folder paths and ignores malformed lines', () => {
    const vdf = `
      "libraryfolders"
      {
        "0"
        {
          "path"    "C:\\\\Program Files (x86)\\\\Steam"
        }
        "1"
        {
          "path"    "D:\\\\SteamLibrary"
        }
        "2"
        {
          "path"    "D:\\\\SteamLibrary"
        }
      }
    `;
    expect(parseSteamLibraryFolders(vdf)).toEqual([
      'C:\\Program Files (x86)\\Steam',
      'D:\\SteamLibrary',
    ]);
    expect(parseSteamLibraryFolders('broken content')).toEqual([]);
  });

  it('parses valid appmanifest_*.acf and filters redistributables/runtimes/malformed manifests', () => {
    const valid = `
      "AppState"
      {
        "appid"      "1145350"
        "name"       "Hades II"
        "installdir" "Hades II"
      }
    `;
    expect(parseSteamAppManifest(valid, 'D:\\SteamLibrary\\')).toEqual({
      externalId: '1145350',
      source: 'steam',
      title: 'Hades II',
      installDir: 'D:\\SteamLibrary\\steamapps\\common\\Hades II',
      executableHints: [],
    });

    const redist = `
      "AppState"
      {
        "appid" "228980"
        "name" "Steamworks Common Redistributables"
        "installdir" "Steamworks Shared"
      }
    `;
    const proton = `
      "AppState"
      {
        "appid" "999999"
        "name" "Proton 9.0"
        "installdir" "Proton 9.0"
      }
    `;
    const missing = '"AppState" { "appid" "abc" }';

    expect(parseSteamAppManifest(redist, 'C:\\Steam')).toBeNull();
    expect(parseSteamAppManifest(proton, 'C:\\Steam')).toBeNull();
    expect(parseSteamAppManifest(missing, 'C:\\Steam')).toBeNull();
    expect(parseSteamAppManifest('not a manifest', 'C:\\Steam')).toBeNull();
  });
});

describe('Epic & launcher parsers (UNIT-11, UNIT-12, AC-10)', () => {
  it('parses valid Epic .item manifest and skips incomplete or malformed JSON', () => {
    const valid = JSON.stringify({
      AppName: 'CelesteApp',
      DisplayName: 'Celeste',
      InstallLocation: 'C:\\Epic\\Celeste\\',
      LaunchExecutable: 'Celeste.exe',
      bIsIncompleteInstall: false,
    });
    expect(parseEpicManifest(valid)).toEqual({
      externalId: 'CelesteApp',
      source: 'epic',
      title: 'Celeste',
      installDir: 'C:\\Epic\\Celeste\\',
      executableHints: ['C:\\Epic\\Celeste\\Celeste.exe'],
    });

    const withoutExe = JSON.stringify({
      AppName: 'NoExe',
      DisplayName: 'Demo',
      InstallLocation: 'C:\\Epic\\Demo',
    });
    expect(parseEpicManifest(withoutExe)?.executableHints).toEqual([]);

    expect(parseEpicManifest(JSON.stringify({ AppName: 'a', DisplayName: 'b', InstallLocation: 'c', bIsIncompleteInstall: true }))).toBeNull();
    expect(parseEpicManifest(JSON.stringify({ AppName: '  ' }))).toBeNull();
    expect(parseEpicManifest('null')).toBeNull();
    expect(parseEpicManifest('{broken json')).toBeNull();
  });

  it('parses GOG registry output and Xbox Appx JSON safely', () => {
    const regOut = `
HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1423049311
    gameID    REG_SZ    1423049311
    gameName    REG_SZ    Cyberpunk 2077
    path    REG_SZ    C:\\GOG Games\\Cyberpunk 2077
    exe    REG_SZ    C:\\GOG Games\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe

HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\incomplete
    gameName    REG_SZ    Missing ID
`;
    expect(parseGogRegistryOutput(regOut)).toEqual([
      {
        externalId: '1423049311',
        source: 'gog',
        title: 'Cyberpunk 2077',
        installDir: 'C:\\GOG Games\\Cyberpunk 2077',
        executableHints: ['C:\\GOG Games\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe'],
      },
    ]);

    const xboxSingle = JSON.stringify({
      PackageFamilyName: 'Microsoft.SunriseBaseGame_8wekyb3d8bbwe',
      Name: 'Forza Horizon 5',
      InstallLocation: 'C:\\XboxGames\\Forza Horizon 5',
    });
    const xboxMixed = JSON.stringify([
      {
        PackageFamilyName: 'AnthropicPBC.Claude_1234567890',
        Name: 'Claude',
        InstallLocation: 'C:\\Program Files\\WindowsApps\\AnthropicPBC.Claude_1.0.0',
        HasGameConfig: false,
      },
      {
        PackageFamilyName: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe',
        Name: 'Microsoft.WindowsCalculator',
        InstallLocation: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsCalculator_11.0',
        HasGameConfig: false,
      },
      {
        PackageFamilyName: 'RandomVendor.App_8wekyb3d8bbwe',
        Name: 'Some Desktop App',
        InstallLocation: 'C:\\Program Files\\WindowsApps\\RandomVendor.App_1.0',
        HasGameConfig: false,
      },
      {
        PackageFamilyName: 'TeamCherry.HollowKnight_8wekyb3d8bbwe',
        Name: 'Hollow Knight',
        InstallLocation: 'C:\\Program Files\\WindowsApps\\TeamCherry.HollowKnight_1.5',
        HasGameConfig: true,
      },
      {
        PackageFamilyName: 'AnthropicPBC.Claude_fake',
        Name: 'Claude',
        InstallLocation: 'C:\\XboxGames\\Claude',
        HasGameConfig: true,
      },
    ]);
    expect(parseXboxAppxJson(xboxMixed)).toEqual([
      {
        externalId: 'TeamCherry.HollowKnight_8wekyb3d8bbwe',
        source: 'xbox',
        title: 'Hollow Knight',
        installDir: 'C:\\Program Files\\WindowsApps\\TeamCherry.HollowKnight_1.5',
        executableHints: [],
      },
    ]);
    expect(parseXboxAppxJson(xboxSingle)).toHaveLength(1);
    expect(parseXboxAppxJson(JSON.stringify([null, { Name: 'Incomplete' }]))).toEqual([]);
    expect(parseXboxAppxJson('')).toEqual([]);
    expect(parseXboxAppxJson('{bad')).toEqual([]);
  });

  it('parses Win32 tracker JSON lines defensively', () => {
    const ok = parseWin32SnapshotLine(
      JSON.stringify({ exe: 'C:\\Games\\Hades2.exe', name: 'Hades2.exe', title: 'Hades II', idleMs: 1200 }),
      5_000,
      false,
    );
    expect(ok).toEqual({
      timestampMs: 5_000,
      foregroundExePath: 'C:\\Games\\Hades2.exe',
      foregroundProcessName: 'Hades2.exe',
      foregroundWindowTitle: 'Hades II',
      idleDurationMs: 1200,
      isTrackingPaused: false,
    });

    expect(parseWin32SnapshotLine('', 100, true).foregroundExePath).toBeNull();
    expect(parseWin32SnapshotLine('{bad', 100, false).idleDurationMs).toBe(0);
    expect(parseWin32SnapshotLine('[]', 100, false).foregroundWindowTitle).toBeNull();
    expect(parseWin32SnapshotLine(JSON.stringify({ exe: '', idleMs: -5 }), 100, false)).toMatchObject({
      foregroundExePath: null,
      idleDurationMs: 0,
    });
  });
});

describe('Demo adapters', () => {
  it('scans curated demo catalog and simulates game start, idle, pause, and stop', async () => {
    const scanner = new DemoLibraryScanner();
    const games = await scanner.scanInstalledGames();
    expect(games).toHaveLength(DEMO_DISCOVERED_GAMES.length);

    const tracker = new DemoTrackerAdapter();
    expect(tracker.mode).toBe('demo');
    expect((await tracker.getSnapshot(0, false)).foregroundExePath).toBeNull();

    const first = games[0];
    if (!first) {
      throw new Error('Expected at least one demo game');
    }
    tracker.startGame(first);
    tracker.setIdleDuration(4_000);
    expect(await tracker.getSnapshot(1_000, true)).toEqual({
      timestampMs: 1_000,
      foregroundExePath: first.executableHints[0] ?? null,
      foregroundProcessName: 'Hades2.exe',
      foregroundWindowTitle: 'Hades II',
      idleDurationMs: 4_000,
      isTrackingPaused: true,
    });

    tracker.stop();
    expect((await tracker.getSnapshot(2_000, false)).foregroundWindowTitle).toBeNull();
  });
});
