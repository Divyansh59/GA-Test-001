import type { GameRecord } from '../../shared/types';
import { getGameToneIndex, getOfficialCoverUrl, getOfficialIconUrl } from '../utils/artwork-display';

interface GameCoverProps {
  gameId: string;
  title: string;
  game?: GameRecord;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Displays official cached cover art when available, or a quiet archival sleeve with the game icon
 * and serif monogram. Zero AI-generated art.
 */
export function GameCover({ gameId, title, game, size = 'md' }: GameCoverProps) {
  const coverUrl = game ? getOfficialCoverUrl(game) : null;
  const iconUrl = game ? getOfficialIconUrl(game) : null;
  const sizeClass = `game-cover game-cover-${size}`;

  if (coverUrl) {
    return (
      <div className={sizeClass} aria-hidden="true">
        <img src={coverUrl} alt="" className="game-cover-img" loading="lazy" />
      </div>
    );
  }

  const tone = getGameToneIndex(gameId);
  return (
    <div className={`${sizeClass} sleeve-tone-${tone} cover-archival`} aria-hidden="true">
      {iconUrl && iconUrl !== coverUrl ? (
        <img src={iconUrl} alt="" className="cover-archival-icon" loading="lazy" />
      ) : (
        <span className="cover-archival-initial">{title.slice(0, 1).toUpperCase() || 'G'}</span>
      )}
    </div>
  );
}
