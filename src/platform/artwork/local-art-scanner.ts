import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { ArtworkSlot } from '../../shared/artwork-types';
import type { GameRecord } from '../../shared/types';

export interface LocalArtCandidate {
  slot: ArtworkSlot;
  filePath: string;
  originDetail: string;
}

export interface LocalArtScannerOptions {
  steamRoot?: string;
  gogProgramData?: string;
  epicProgramData?: string;
  exists?: (targetPath: string) => Promise<boolean>;
  readText?: (targetPath: string) => Promise<string>;
  listDir?: (dirPath: string) => Promise<string[]>;
}

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.ico'] as const;

async function defaultExists(targetPath: string): Promise<boolean> {
  try {
    await readFile(targetPath, { flag: 'r' });
    return true;
  } catch {
    return false;
  }
}

async function defaultReadText(targetPath: string): Promise<string> {
  return readFile(targetPath, 'utf8');
}

async function defaultListDir(dirPath: string): Promise<string[]> {
  try {
    return await readdir(dirPath);
  } catch {
    return [];
  }
}

/** Extracts the raw launcher ID from a `source:externalId` GameRecord ID. */
export function extractLauncherExternalId(game: Pick<GameRecord, 'id' | 'source'>): string {
  const prefix = `${game.source}:`;
  return game.id.startsWith(prefix) ? game.id.slice(prefix.length) : game.id;
}

function joinLocalPath(base: string, ...segments: string[]): string {
  // Keep Windows drive paths clean when running unit tests on Linux.
  if (/^[a-zA-Z]:[\\/]/.test(base)) {
    return path.win32.join(base, ...segments);
  }
  return path.join(base, ...segments);
}

/**
 * Pure parser extracting declared Xbox package visual asset paths from `MicrosoftGame.config`.
 * Uses bounded attribute matching with zero external XML dependencies.
 */
export function parseMicrosoftGameConfigAssets(
  xmlText: string,
  installDir: string,
): LocalArtCandidate[] {
  const candidates: LocalArtCandidate[] = [];
  const attrMap: Array<{ attr: string; slot: ArtworkSlot; detail: string }> = [
    { attr: 'Square150x150Logo', slot: 'cover', detail: 'MicrosoftGame.config Square150x150Logo' },
    { attr: 'StoreLogo', slot: 'cover', detail: 'MicrosoftGame.config StoreLogo' },
    { attr: 'SplashScreenImage', slot: 'hero', detail: 'MicrosoftGame.config SplashScreenImage' },
    { attr: 'Square44x44Logo', slot: 'icon', detail: 'MicrosoftGame.config Square44x44Logo' },
    { attr: 'Logo', slot: 'logo', detail: 'MicrosoftGame.config Logo' },
  ];

  const seenSlots = new Set<ArtworkSlot>();
  for (const { attr, slot, detail } of attrMap) {
    if (seenSlots.has(slot)) {
      continue;
    }
    const regex = new RegExp(`\\b${attr}\\s*=\\s*"([^"]{1,260})"`, 'i');
    const match = regex.exec(xmlText);
    const rel = match?.[1]?.trim();
    if (!rel || rel.includes('..') || path.isAbsolute(rel)) {
      continue;
    }
    seenSlots.add(slot);
    candidates.push({
      slot,
      filePath: joinLocalPath(installDir, rel),
      originDetail: detail,
    });
  }
  return candidates;
}

/**
 * Discovers local official artwork files already present on disk from Steam, GOG, Epic, Xbox,
 * or standalone game directories. Never fabricates placeholders or reads outside expected folders.
 */
export async function findLocalLauncherArtwork(
  game: GameRecord,
  options: LocalArtScannerOptions = {},
): Promise<LocalArtCandidate[]> {
  const exists = options.exists ?? defaultExists;
  const readText = options.readText ?? defaultReadText;
  const listDir = options.listDir ?? defaultListDir;
  const externalId = game.artwork?.overrideStoreId ?? extractLauncherExternalId(game);
  const candidates: LocalArtCandidate[] = [];

  const pushIfExists = async (slot: ArtworkSlot, filePath: string, originDetail: string) => {
    if (await exists(filePath)) {
      candidates.push({ slot, filePath, originDetail });
    }
  };

  if (game.source === 'steam' && /^\d+$/.test(externalId)) {
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const steamRoot = options.steamRoot ?? joinLocalPath(programFilesX86, 'Steam');
    const cacheDir = joinLocalPath(steamRoot, 'appcache', 'librarycache');
    const nestedDir = joinLocalPath(cacheDir, externalId);

    const steamPatterns: Array<{ slot: ArtworkSlot; names: string[]; label: string }> = [
      {
        slot: 'cover',
        names: [`${externalId}_library_600x900.jpg`, `${externalId}_library_600x900.png`],
        label: `Steam librarycache (${externalId})`,
      },
      {
        slot: 'hero',
        names: [`${externalId}_library_hero.jpg`, `${externalId}_library_hero.png`],
        label: `Steam librarycache hero (${externalId})`,
      },
      {
        slot: 'logo',
        names: [`${externalId}_logo.png`, `${externalId}_logo.webp`],
        label: `Steam librarycache logo (${externalId})`,
      },
      {
        slot: 'icon',
        names: [`${externalId}_icon.jpg`, `${externalId}_icon.ico`, `${externalId}_header.jpg`],
        label: `Steam librarycache icon (${externalId})`,
      },
    ];

    const nestedFiles = await listDir(nestedDir);
    for (const pattern of steamPatterns) {
      for (const fileName of pattern.names) {
        const flatPath = joinLocalPath(cacheDir, fileName);
        if (await exists(flatPath)) {
          candidates.push({ slot: pattern.slot, filePath: flatPath, originDetail: pattern.label });
          break;
        }
        const stripped = fileName.replace(`${externalId}_`, '');
        if (nestedFiles.some((f) => f.toLowerCase() === stripped.toLowerCase())) {
          candidates.push({
            slot: pattern.slot,
            filePath: joinLocalPath(nestedDir, stripped),
            originDetail: pattern.label,
          });
          break;
        }
      }
    }
  }

  if (game.source === 'xbox' && game.installDir) {
    const configPaths = [
      joinLocalPath(game.installDir, 'MicrosoftGame.config'),
      joinLocalPath(game.installDir, 'Content', 'MicrosoftGame.config'),
    ];
    for (const cfgPath of configPaths) {
      if (await exists(cfgPath)) {
        try {
          const xml = await readText(cfgPath);
          const baseDir = cfgPath.replace(/[\\/]+MicrosoftGame\.config$/i, '');
          for (const asset of parseMicrosoftGameConfigAssets(xml, baseDir)) {
            if (await exists(asset.filePath)) {
              candidates.push(asset);
            }
          }
          break;
        } catch {
          // Ignore unreadable config XML and fall through to store sources.
        }
      }
    }
  }

  if (game.source === 'gog' && game.installDir) {
    const icoCandidates = [`goggame-${externalId}.ico`, 'support.ico', 'game.ico'];
    for (const name of icoCandidates) {
      await pushIfExists('icon', joinLocalPath(game.installDir, name), `GOG local (${name})`);
    }
    const gogData = options.gogProgramData ?? joinLocalPath(process.env['ProgramData'] ?? 'C:\\ProgramData', 'GOG.com', 'Galaxy');
    const gogWebCache = joinLocalPath(gogData, 'webcache', externalId);
    const cachedFiles = await listDir(gogWebCache);
    for (const file of cachedFiles) {
      const lower = file.toLowerCase();
      if (lower.includes('cover') || lower.includes('boxart')) {
        candidates.push({ slot: 'cover', filePath: joinLocalPath(gogWebCache, file), originDetail: `GOG webcache (${externalId})` });
      } else if (lower.includes('background') || lower.includes('hero')) {
        candidates.push({ slot: 'hero', filePath: joinLocalPath(gogWebCache, file), originDetail: `GOG webcache (${externalId})` });
      } else if (lower.includes('logo')) {
        candidates.push({ slot: 'logo', filePath: joinLocalPath(gogWebCache, file), originDetail: `GOG webcache (${externalId})` });
      }
    }
  }

  if (game.source === 'epic' && game.installDir) {
    const epicData =
      options.epicProgramData ??
      joinLocalPath(process.env['ProgramData'] ?? 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data');
    const catalogDir = joinLocalPath(epicData, 'Catalog');
    const catalogFiles = await listDir(catalogDir);
    for (const file of catalogFiles) {
      const lower = file.toLowerCase();
      if (lower.includes(externalId.toLowerCase()) && IMAGE_EXTS.some((ext) => lower.endsWith(ext))) {
        candidates.push({
          slot: 'cover',
          filePath: joinLocalPath(catalogDir, file),
          originDetail: `Epic local catalog (${externalId})`,
        });
      }
    }
  }

  // Standalone / custom or any launcher installDir with explicit local asset files.
  if (game.installDir) {
    const localSlots: Array<{ slot: ArtworkSlot; stems: string[] }> = [
      { slot: 'cover', stems: ['cover', 'poster', 'boxart'] },
      { slot: 'hero', stems: ['hero', 'banner', 'background'] },
      { slot: 'logo', stems: ['logo'] },
      { slot: 'icon', stems: ['icon'] },
    ];
    for (const { slot, stems } of localSlots) {
      for (const stem of stems) {
        for (const ext of IMAGE_EXTS) {
          const filePath = joinLocalPath(game.installDir, `${stem}${ext}`);
          if (await exists(filePath)) {
            candidates.push({ slot, filePath, originDetail: `Local install (${stem}${ext})` });
            break;
          }
        }
      }
    }
  }

  return candidates;
}
