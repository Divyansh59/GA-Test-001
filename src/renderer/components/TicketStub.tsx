import { Trash2 } from 'lucide-react';
import type { GameRecord, SessionRecord } from '../../shared/types';
import { getGameSourceLabel, getOfficialIconUrl } from '../utils/artwork-display';
import { formatDurationCompact, formatTimeOfDay } from '../utils/format';

interface TicketStubProps {
  session: SessionRecord;
  game?: GameRecord;
  onSelectGame?: (gameId: string) => void;
  onDelete?: (sessionId: string) => void;
  testId?: string;
  deleteTestId?: string;
}

/**
 * Perforated ticket-stub entry for Sessions memory journal and Game Detail logs.
 * Features subtle semicircular tear notches, monospace serial, and quiet actions.
 */
export function TicketStub({
  session,
  game,
  onSelectGame,
  onDelete,
  testId,
  deleteTestId,
}: TicketStubProps) {
  const title = game?.title ?? session.gameId;
  const sourceLabel = game ? getGameSourceLabel(game.source) : 'Session';
  const iconUrl = game ? getOfficialIconUrl(game) : null;
  const serial = session.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || '000001';
  const startText = formatTimeOfDay(session.startedAtMs);
  const endText = session.endedAtMs ? formatTimeOfDay(session.endedAtMs) : 'Now';

  return (
    <article className="ticket-stub" data-testid={testId}>
      <span className="ticket-notch ticket-notch-left" aria-hidden="true" />
      <span className="ticket-notch ticket-notch-right" aria-hidden="true" />

      <div className="ticket-main">
        {iconUrl ? (
          <img src={iconUrl} alt="" className="ticket-thumb" loading="lazy" />
        ) : (
          <div className="ticket-thumb ticket-thumb-fallback" aria-hidden="true">
            {title.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="ticket-info">
          {onSelectGame && game ? (
            <button
              type="button"
              className="ticket-title-btn"
              onClick={() => {
                onSelectGame(game.id);
              }}
            >
              {title}
            </button>
          ) : (
            <span className="ticket-title">{title}</span>
          )}
          <span className="ticket-meta">
            {sourceLabel} · {startText} – {endText}
            {session.status === 'recovered' ? ' · Recovered' : ''}
            {session.status === 'active' ? ' · Live' : ''}
          </span>
        </div>
      </div>

      <div className="ticket-tear-line" aria-hidden="true" />

      <div className="ticket-stub-end">
        <div className="ticket-metrics">
          <span className="ticket-active tabular">{formatDurationCompact(session.activeMs)}</span>
          <span className="ticket-serial tabular">
            #{serial} · {formatDurationCompact(session.idleExcludedMs)} idle cut
          </span>
        </div>
        {onDelete ? (
          <button
            type="button"
            className="ticket-delete-btn"
            data-testid={deleteTestId}
            onClick={() => {
              onDelete(session.id);
            }}
            aria-label={`Delete session for ${title}`}
            title="Delete session"
          >
            <Trash2 size={14} strokeWidth={1.7} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </article>
  );
}
