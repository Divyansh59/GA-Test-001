import type { DiscoveredGame } from '../../shared/types';

/** Curated deterministic library used in Demo Mode (Linux/macOS dev, previews, and CI E2E). */
export const DEMO_DISCOVERED_GAMES: readonly DiscoveredGame[] = [
  {
    externalId: '1145350',
    source: 'steam',
    title: 'Hades II',
    installDir: 'C:\\SteamLibrary\\steamapps\\common\\Hades II',
    executableHints: ['C:\\SteamLibrary\\steamapps\\common\\Hades II\\Ship\\Hades2.exe'],
  },
  {
    externalId: '2379780',
    source: 'steam',
    title: 'Balatro',
    installDir: 'C:\\SteamLibrary\\steamapps\\common\\Balatro',
    executableHints: ['C:\\SteamLibrary\\steamapps\\common\\Balatro\\Balatro.exe'],
  },
  {
    externalId: '367520',
    source: 'steam',
    title: 'Hollow Knight',
    installDir: 'C:\\SteamLibrary\\steamapps\\common\\Hollow Knight',
    executableHints: ['C:\\SteamLibrary\\steamapps\\common\\Hollow Knight\\hollow_knight.exe'],
  },
  {
    externalId: 'cyberpunk-2077',
    source: 'gog',
    title: 'Cyberpunk 2077',
    installDir: 'C:\\GOG Games\\Cyberpunk 2077',
    executableHints: ['C:\\GOG Games\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe'],
  },
  {
    externalId: 'celeste-epic',
    source: 'epic',
    title: 'Celeste',
    installDir: 'C:\\Program Files\\Epic Games\\Celeste',
    executableHints: ['C:\\Program Files\\Epic Games\\Celeste\\Celeste.exe'],
  },
  {
    externalId: 'forza-horizon-5',
    source: 'xbox',
    title: 'Forza Horizon 5',
    installDir: 'C:\\XboxGames\\Forza Horizon 5',
    executableHints: ['C:\\XboxGames\\Forza Horizon 5\\Content\\ForzaHorizon5.exe'],
  },
];
