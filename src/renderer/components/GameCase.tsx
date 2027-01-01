import type { GameRecord } from '../../shared/types';
import {
  getGameSourceLabel,
  getGameToneIndex,
  getOfficialCoverUrl,
  getOfficialIconUrl,
} from '../utils/artwork-display';
import { Duration } from './Duration';

interface GameCaseProps {
  game: GameRecord;
  activeMs?: number;
  subtitle?: string;
  isLive?: boolean;
  onClick?: () => void;
  testId?: string;
  variant?: 'shelf' | 'wall';
  rankIndex?: number;
}

/**
 * Physical upright game case for Home's Collector's Shelf and Library's Cover Wall.
 * Displays real official cached cover art when available; otherwise renders an understated
 * archival clothbound sleeve with the game's icon and Fraunces typography (zero AI art).
 */
export function GameCase({
  game,
  activeMs,
  subtitle,
  isLive = false,
  onClick,
  testId,
  variant = 'shelf',
  rankIndex,
}: GameCaseProps) {
  const coverUrl = getOfficialCoverUrl(game);
  const iconUrl = getOfficialIconUrl(game);
  const toneIdx = getGameToneIndex(game.id);
  const sourceLabel = getGameSourceLabel(game.source);

  const inner = (
    <>
      <div className="game-case-body">
        <div className="game-case-spine-edge" aria-hidden="true" />
        <div className="game-case-sheen" aria-hidden="true" />

        {coverUrl ? (
          <img
            src={coverUrl}
            alt={`${game.title} official cover`}
            className="game-case-img"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className={`game-case-sleeve sleeve-tone-${toneIdx}${isLive ? ' sleeve-live' : ''}`}>
            <span className="sleeve-source">{sourceLabel}</span>
            <div className="sleeve-center">
              {iconUrl && iconUrl !== coverUrl ? (
                <img src={iconUrl} alt="" className="sleeve-icon" loading="lazy" />
              ) : (
                <span className="sleeve-folio" aria-hidden="true">
                  {rankIndex !== undefined ? String(rankIndex + 1).padStart(2, '0') : game.title.slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <span className="sleeve-title">{game.title}</span>
          </div>
        )}

        {isLive ? <span className="case-now-ribbon">Now playing</span> : null}
      </div>

      <div className="game-case-caption">
        <span className="game-case-title">{game.title}</span>
        <span className="game-case-meta">
          {subtitle ?? sourceLabel}
          {activeMs !== undefined ? (
            <>
              {' · '}
              <span className="tabular">
                <Duration ms={activeMs} />
              </span>
            </>
          ) : null}
        </span>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={`game-case game-case-${variant}`}
        data-testid={testId}
        onClick={onClick}
        aria-label={`Open ${game.title}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div className={`game-case game-case-${variant}`} data-testid={testId}>
      {inner}
    </div>
  );
}
