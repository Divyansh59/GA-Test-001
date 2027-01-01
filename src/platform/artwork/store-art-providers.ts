import type { ArtworkSlot, IgdbCredentials } from '../../shared/artwork-types';
import { isPlainObject } from '../../shared/ipc-contracts';
import type { GameRecord } from '../../shared/types';
import { extractLauncherExternalId } from './local-art-scanner';

export interface RemoteArtCandidate {
  slot: ArtworkSlot;
  url: string;
  origin: 'official-store' | 'igdb';
  originDetail: string;
}

export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
  json: () => Promise<unknown>;
}>;

const REQUEST_TIMEOUT_MS = 8_000;

function makeTimeoutSignal(timeoutMs = REQUEST_TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

/**
 * Builds official Steam store CDN asset URLs for a numeric Steam AppID.
 * Ordered with crisp 2x/fastly assets first and cloudflare fallback second.
 */
export function buildSteamCdnCandidates(appId: string): RemoteArtCandidate[] {
  if (!/^\d+$/.test(appId)) {
    return [];
  }
  const fastly = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}`;
  const cf = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
  return [
    { slot: 'cover', url: `${fastly}/library_600x900.jpg`, origin: 'official-store', originDetail: `Steam CDN (${appId})` },
    { slot: 'cover', url: `${cf}/library_600x900.jpg`, origin: 'official-store', originDetail: `Steam CDN fallback (${appId})` },
    { slot: 'hero', url: `${fastly}/library_hero.jpg`, origin: 'official-store', originDetail: `Steam CDN hero (${appId})` },
    { slot: 'hero', url: `${cf}/library_hero.jpg`, origin: 'official-store', originDetail: `Steam CDN hero fallback (${appId})` },
    { slot: 'logo', url: `${fastly}/logo.png`, origin: 'official-store', originDetail: `Steam CDN logo (${appId})` },
    { slot: 'logo', url: `${cf}/logo.png`, origin: 'official-store', originDetail: `Steam CDN logo fallback (${appId})` },
    { slot: 'icon', url: `${fastly}/capsule_231x87.jpg`, origin: 'official-store', originDetail: `Steam CDN capsule (${appId})` },
    { slot: 'icon', url: `${cf}/header.jpg`, origin: 'official-store', originDetail: `Steam CDN header (${appId})` },
  ];
}

/** Queries the official GOG v2 public game API by numeric GOG product ID. */
export async function fetchGogStoreCandidates(
  productId: string,
  fetchImpl: FetchLike,
): Promise<{ candidates: RemoteArtCandidate[]; error?: string }> {
  if (!/^\d+$/.test(productId)) {
    return { candidates: [], error: `Non-numeric GOG ID "${productId}" — use Fix Match to supply the numeric GOG product ID.` };
  }
  try {
    const res = await fetchImpl(`https://api.gog.com/v2/games/${productId}`, {
      signal: makeTimeoutSignal(),
    });
    if (!res.ok) {
      return { candidates: [], error: `GOG API returned HTTP ${res.status} for ID ${productId}` };
    }
    const payload = await res.json();
    if (!isPlainObject(payload) || !isPlainObject(payload['_links'])) {
      return { candidates: [], error: `GOG API returned unexpected metadata shape for ID ${productId}` };
    }
    const links = payload['_links'];
    const readHref = (key: string): string | null => {
      const entry = links[key];
      if (!isPlainObject(entry) || typeof entry['href'] !== 'string') {
        return null;
      }
      const href = entry['href'].trim();
      return href.startsWith('https://') ? href.replace('{formatter}', '') : null;
    };

    const candidates: RemoteArtCandidate[] = [];
    const boxArt = readHref('boxArtImage');
    const bg = readHref('backgroundImage');
    const logo = readHref('logo');
    const icon = readHref('icon');

    if (boxArt) {
      candidates.push({ slot: 'cover', url: boxArt, origin: 'official-store', originDetail: `GOG Store (${productId})` });
    }
    if (bg) {
      candidates.push({ slot: 'hero', url: bg, origin: 'official-store', originDetail: `GOG Store hero (${productId})` });
    }
    if (logo) {
      candidates.push({ slot: 'logo', url: logo, origin: 'official-store', originDetail: `GOG Store logo (${productId})` });
    }
    if (icon) {
      candidates.push({ slot: 'icon', url: icon, origin: 'official-store', originDetail: `GOG Store icon (${productId})` });
    }
    return { candidates };
  } catch (error) {
    return {
      candidates: [],
      error: `GOG API unreachable: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Resolves official store artwork URLs strictly by launcher ID (never fuzzy-guessing when ID is absent).
 */
export async function findOfficialStoreCandidates(
  game: GameRecord,
  fetchImpl: FetchLike,
): Promise<{ candidates: RemoteArtCandidate[]; errors: string[] }> {
  const source = game.artwork?.overrideSource ?? game.source;
  const externalId = game.artwork?.overrideStoreId ?? extractLauncherExternalId(game);

  if (source === 'steam') {
    const candidates = buildSteamCdnCandidates(externalId);
    if (candidates.length === 0) {
      return {
        candidates: [],
        errors: [`Invalid Steam AppID "${externalId}" — use Fix Match to enter the numeric AppID.`],
      };
    }
    return { candidates, errors: [] };
  }

  if (source === 'gog') {
    const result = await fetchGogStoreCandidates(externalId, fetchImpl);
    return { candidates: result.candidates, errors: result.error ? [result.error] : [] };
  }

  if (source === 'epic') {
    return {
      candidates: [],
      errors: [
        `No unauthenticated official Epic CDN endpoint for manifest ID "${externalId}" — local launcher art is checked first; configure IGDB credentials or use Fix Match (Steam AppID / local file) as fallback.`,
      ],
    };
  }

  if (source === 'xbox') {
    return {
      candidates: [],
      errors: [
        `Xbox assets are sourced from local MicrosoftGame.config first — if missing, configure IGDB credentials or use Fix Match.`,
      ],
    };
  }

  return { candidates: [], errors: [] };
}

/**
 * Optional IGDB fallback (zero embedded secrets).
 * Activates only when the user supplies Twitch/IGDB credentials in Settings or environment.
 */
export async function findIgdbCandidates(
  game: GameRecord,
  credentials: IgdbCredentials | null,
  fetchImpl: FetchLike,
): Promise<{ candidates: RemoteArtCandidate[]; error?: string }> {
  if (!credentials || !credentials.clientId.trim() || !credentials.clientSecret.trim()) {
    return { candidates: [], error: 'IGDB fallback not configured (no user API credentials supplied).' };
  }

  try {
    const tokenParams = new URLSearchParams({
      client_id: credentials.clientId.trim(),
      client_secret: credentials.clientSecret.trim(),
      grant_type: 'client_credentials',
    });
    const tokenRes = await fetchImpl(`https://id.twitch.tv/oauth2/token?${tokenParams.toString()}`, {
      method: 'POST',
      signal: makeTimeoutSignal(),
    });
    if (!tokenRes.ok) {
      return { candidates: [], error: `Twitch OAuth returned HTTP ${tokenRes.status}` };
    }
    const tokenJson = await tokenRes.json();
    const accessToken = isPlainObject(tokenJson) && typeof tokenJson['access_token'] === 'string'
      ? tokenJson['access_token']
      : null;
    if (!accessToken) {
      return { candidates: [], error: 'Twitch OAuth response missing access_token.' };
    }

    const overrideIgdbId =
      game.artwork?.overrideSource === 'igdb' && game.artwork.overrideStoreId && /^\d+$/.test(game.artwork.overrideStoreId)
        ? game.artwork.overrideStoreId
        : null;
    const escapedTitle = game.title.replaceAll('"', '\\"').slice(0, 120);
    const body = overrideIgdbId
      ? `fields id,name,cover.image_id,artworks.image_id; where id = ${overrideIgdbId}; limit 1;`
      : `search "${escapedTitle}"; fields id,name,cover.image_id,artworks.image_id; limit 1;`;

    const igdbRes = await fetchImpl('https://api.igdb.com/v4/games', {
      method: 'POST',
      headers: {
        'Client-ID': credentials.clientId.trim(),
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
        'Content-Type': 'text/plain',
      },
      body,
      signal: makeTimeoutSignal(),
    });
    if (!igdbRes.ok) {
      return { candidates: [], error: `IGDB API returned HTTP ${igdbRes.status}` };
    }

    const rows = await igdbRes.json();
    if (!Array.isArray(rows) || rows.length === 0 || !isPlainObject(rows[0])) {
      return { candidates: [], error: `IGDB returned no match for "${game.title}".` };
    }

    const row = rows[0];
    const igdbId = typeof row['id'] === 'number' ? String(row['id']) : 'unknown';
    const candidates: RemoteArtCandidate[] = [];

    if (isPlainObject(row['cover']) && typeof row['cover']['image_id'] === 'string') {
      const imgId = row['cover']['image_id'];
      candidates.push({
        slot: 'cover',
        url: `https://images.igdb.com/igdb/image/upload/t_cover_big/${imgId}.jpg`,
        origin: 'igdb',
        originDetail: `IGDB cover (#${igdbId})`,
      });
    }

    const artworks = row['artworks'];
    if (Array.isArray(artworks) && isPlainObject(artworks[0]) && typeof artworks[0]['image_id'] === 'string') {
      const imgId = artworks[0]['image_id'];
      candidates.push({
        slot: 'hero',
        url: `https://images.igdb.com/igdb/image/upload/t_1080p/${imgId}.jpg`,
        origin: 'igdb',
        originDetail: `IGDB artwork (#${igdbId})`,
      });
    }

    return { candidates };
  } catch (error) {
    return {
      candidates: [],
      error: `IGDB lookup failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
