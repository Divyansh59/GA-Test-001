import coverSample1 from '../assets/cover-sample-1.jpg';
import coverSample2 from '../assets/cover-sample-2.jpg';

interface GameCoverProps {
  gameId: string;
  title: string;
  size?: 'sm' | 'md' | 'lg';
}

const BUNDLED_COVERS: Readonly<Record<string, string>> = {
  'steam:1145350': coverSample1,
  'xbox:forza-horizon-5': coverSample2,
};

function getMonogram(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? 'G';
  const second = words.length > 1 ? (words[1]?.[0] ?? '') : (words[0]?.[1] ?? '');
  return `${first}${second}`.toUpperCase();
}

function pickFallbackVariant(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  }
  return hash % 5;
}

/** Displays bundled cover artwork when available, falling back to a seeded cinematic gradient + monogram. */
export function GameCover({ gameId, title, size = 'md' }: GameCoverProps) {
  const artwork = BUNDLED_COVERS[gameId];
  const sizeClass = `game-cover game-cover-${size}`;

  if (artwork) {
    return (
      <div className={sizeClass} aria-hidden="true">
        <img src={artwork} alt="" className="game-cover-img" loading="lazy" />
      </div>
    );
  }

  const variant = pickFallbackVariant(`${gameId}:${title}`);
  return (
    <div className={`${sizeClass} cover-fallback cover-fallback-${variant}`} aria-hidden="true">
      <span className="cover-monogram">{getMonogram(title)}</span>
    </div>
  );
}
