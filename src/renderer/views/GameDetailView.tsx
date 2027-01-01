import { useMemo, useState } from 'react';
import { formatDateKey, getLocalUtcOffsetMinutes } from '../../core';
import type { GameRecord } from '../../shared/types';
import type { PlaylogClientSnapshot } from '../api/client';
import { BarChart, type BarChartDatum } from '../components/BarChart';
import { ConfirmDangerDialog } from '../components/ConfirmDangerDialog';
import { Duration } from '../components/Duration';
import { EmptyState } from '../components/EmptyState';
import { formatRelativeTime, formatSourceLabel } from '../utils/format';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

const MS_DAY = 86_400_000;
const IDLE_OVERRIDE_OPTIONS = [1, 2, 5, 10, 15, 30];

interface GameDetailViewProps {
  snapshot: PlaylogClientSnapshot;
  nowMs: number;
  selectedGameId: string | null;
  onSelectGame: (gameId: string) => void;
  onBackToLibrary: () => void;
  onUpdateGame: (
    gameId: string,
    patch: Partial<Pick<GameRecord, 'excluded' | 'idleThresholdOverrideMs' | 'notes'>>,
  ) => void;
  onDeleteSession: (sessionId: string) => void;
  onRemoveGame: (gameId: string) => void;
}

function formatClockTime(timestampMs: number | null): string {
  if (timestampMs === null) {
    return 'In progress';
  }
  return new Date(timestampMs).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDay(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString(undefined, { day: 'numeric' });
}

export function GameDetailView({
  snapshot,
  nowMs,
  selectedGameId,
  onSelectGame,
  onBackToLibrary,
  onUpdateGame,
  onDeleteSession,
  onRemoveGame,
}: GameDetailViewProps) {
  const { database, tracker } = snapshot;
  const activeGame =
    database.games.find((g) => g.id === selectedGameId) ?? database.games[0] ?? null;

  const [draftsByGame, setDraftsByGame] = useState<Record<string, string>>({});
  const [savedGameId, setSavedGameId] = useState<string | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  const draftNotes = activeGame ? (draftsByGame[activeGame.id] ?? activeGame.notes) : '';
  const notesSaved = activeGame !== null && savedGameId === activeGame.id;

  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );
  const statsMap = useMemo(() => aggregateByGame(allSessions), [allSessions]);

  const gameSessions = useMemo(() => {
    if (!activeGame) {
      return [];
    }
    return allSessions
      .filter((s) => s.gameId === activeGame.id)
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
  }, [allSessions, activeGame]);

  const offset = getLocalUtcOffsetMinutes(nowMs);
  const chartData = useMemo<BarChartDatum[]>(() => {
    const totals = new Map<string, number>();
    for (const session of gameSessions) {
      for (const [key, ms] of Object.entries(session.dailyBuckets)) {
        totals.set(key, (totals.get(key) ?? 0) + ms);
      }
    }
    const items: BarChartDatum[] = [];
    for (let daysAgo = 13; daysAgo >= 0; daysAgo -= 1) {
      const ts = nowMs - daysAgo * MS_DAY;
      const key = formatDateKey(ts, offset);
      items.push({
        key,
        label: daysAgo === 0 ? 'Today' : formatShortDay(ts),
        valueMs: totals.get(key) ?? 0,
        isToday: daysAgo === 0,
      });
    }
    return items;
  }, [gameSessions, nowMs, offset]);

  if (!activeGame) {
    return (
      <div className="view-stack" data-testid="sessions-view">
        <header className="view-header">
          <h1 className="view-title">Sessions</h1>
        </header>
        <div className="surface">
          <EmptyState
            title="No games in library"
            description="Rescan installed games or add a custom game in Library to inspect sessions."
            actionLabel="Open library"
            actionTestId="sessions-open-library-btn"
            onAction={onBackToLibrary}
          />
        </div>
      </div>
    );
  }

  const stats = statsMap.get(activeGame.id) ?? {
    activeMs: 0,
    idleExcludedMs: 0,
    sessionCount: 0,
    longestSessionMs: 0,
    lastPlayedMs: null,
  };

  return (
    <div className="view-stack" data-testid="game-detail-view">
      <div className="detail-topbar">
        <button
          type="button"
          className="btn-link"
          data-testid="detail-back-btn"
          onClick={onBackToLibrary}
        >
          ← Back to Library
        </button>

        <select
          id="detail-game-select"
          data-testid="detail-game-select"
          className="select"
          aria-label="Select game"
          value={activeGame.id}
          onChange={(event) => {
            onSelectGame(event.target.value);
          }}
        >
          {database.games.map((game) => (
            <option key={game.id} value={game.id}>
              {game.title}
            </option>
          ))}
        </select>
      </div>

      <header className="view-header">
        <div>
          <div className="status-row">
            <span className="source-tag">{formatSourceLabel(activeGame.source)}</span>
            {activeGame.excluded ? <span className="source-tag tag-muted">Excluded</span> : null}
          </div>
          <h1 className="view-title detail-title">{activeGame.title}</h1>
          <p className="view-subtitle mono-path">{activeGame.installDir}</p>
        </div>

        <button
          type="button"
          id="remove-game-btn"
          data-testid="remove-game-btn"
          className="btn btn-ghost-danger"
          onClick={() => {
            setConfirmRemoveOpen(true);
          }}
        >
          Remove game
        </button>
      </header>

      <section className="metrics-strip-5" aria-label="Game statistics">
        <div className="metric-card surface">
          <span className="metric-label">Total active</span>
          <span className="metric-value" data-testid="detail-total-active">
            <Duration ms={stats.activeMs} />
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Idle excluded</span>
          <span className="metric-value" data-testid="detail-idle-excluded">
            <Duration ms={stats.idleExcludedMs} />
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Sessions</span>
          <span className="metric-value tabular" data-testid="detail-session-count">
            {stats.sessionCount}
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Longest session</span>
          <span className="metric-value">
            <Duration ms={stats.longestSessionMs} />
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Last played</span>
          <span className="metric-value metric-value-sm">
            {formatRelativeTime(stats.lastPlayedMs, nowMs)}
          </span>
        </div>
      </section>

      <section className="detail-grid">
        <div className="surface section-panel">
          <div className="panel-header">
            <h2 className="panel-title">Last 14 days</h2>
            <span className="panel-meta">Active time</span>
          </div>
          <BarChart
            data={chartData}
            testId="detail-14day-chart"
            ariaLabel={`Active playtime for ${activeGame.title} over the last 14 days`}
          />
        </div>

        <div className="surface section-panel">
          <h2 className="panel-title">Tracking rules &amp; notes</h2>

          <label className="toggle-row">
            <span>
              <span className="toggle-label">Exclude from tracking</span>
              <span className="toggle-hint">Skip this executable during background polling.</span>
            </span>
            <input
              id="game-exclude-toggle"
              data-testid="game-exclude-toggle"
              type="checkbox"
              checked={activeGame.excluded}
              onChange={(event) => {
                onUpdateGame(activeGame.id, { excluded: event.target.checked });
              }}
            />
          </label>

          <label className="field">
            <span className="field-label">Idle threshold override</span>
            <select
              id="game-idle-override"
              data-testid="game-idle-override"
              className="select"
              value={
                activeGame.idleThresholdOverrideMs === null
                  ? 'inherit'
                  : String(Math.round(activeGame.idleThresholdOverrideMs / 60_000))
              }
              onChange={(event) => {
                const raw = event.target.value;
                onUpdateGame(activeGame.id, {
                  idleThresholdOverrideMs: raw === 'inherit' ? null : Number(raw) * 60_000,
                });
              }}
            >
              <option value="inherit">
                Inherit global ({Math.round(database.settings.idleThresholdMs / 60_000)} min)
              </option>
              {IDLE_OVERRIDE_OPTIONS.map((mins) => (
                <option key={mins} value={String(mins)}>
                  {mins} min
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Notes</span>
            <textarea
              id="game-notes-input"
              data-testid="game-notes-input"
              className="textarea"
              rows={3}
              maxLength={4_000}
              placeholder="Boss strategies, build notes, goals…"
              value={draftNotes}
              onChange={(event) => {
                const nextValue = event.target.value;
                setDraftsByGame((prev) => ({ ...prev, [activeGame.id]: nextValue }));
                setSavedGameId((prev) => (prev === activeGame.id ? null : prev));
              }}
            />
          </label>

          <div className="notes-actions">
            <button
              type="button"
              id="save-game-notes-btn"
              data-testid="save-game-notes-btn"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                onUpdateGame(activeGame.id, { notes: draftNotes });
                setSavedGameId(activeGame.id);
              }}
            >
              Save notes
            </button>
            {notesSaved ? (
              <span className="saved-hint" data-testid="notes-saved-hint">
                Saved
              </span>
            ) : null}
          </div>
        </div>
      </section>

      <section className="surface section-panel">
        <div className="panel-header">
          <h2 className="panel-title">Session log</h2>
          <span className="panel-meta">{gameSessions.length} recorded</span>
        </div>

        {gameSessions.length === 0 ? (
          <EmptyState
            title="No sessions recorded yet"
            description="Playtime sessions appear here once active play exceeds the minimum session duration."
          />
        ) : (
          <div className="table-wrap">
            <table className="session-table" data-testid="session-log-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Active</th>
                  <th>Idle</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {gameSessions.map((session) => (
                  <tr key={session.id} data-testid={`session-row-${session.id}`}>
                    <td>{new Date(session.startedAtMs).toLocaleDateString()}</td>
                    <td className="tabular">{formatClockTime(session.startedAtMs)}</td>
                    <td className="tabular">{formatClockTime(session.endedAtMs)}</td>
                    <td>
                      <Duration ms={session.activeMs} />
                    </td>
                    <td className="muted-cell">
                      <Duration ms={session.idleExcludedMs} />
                    </td>
                    <td>
                      <span
                        className={`source-tag${session.status === 'active' ? ' tag-active' : ''}`}
                      >
                        {session.status}
                      </span>
                    </td>
                    <td className="action-cell">
                      <button
                        type="button"
                        data-testid={`delete-session-${session.id}`}
                        className="btn-link danger-link"
                        disabled={session.status === 'active'}
                        onClick={() => {
                          setPendingDeleteSessionId(session.id);
                        }}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDangerDialog
        open={pendingDeleteSessionId !== null}
        title="Delete session?"
        description="This permanently removes the selected playtime session from your local history."
        confirmLabel="Delete session"
        onCancel={() => {
          setPendingDeleteSessionId(null);
        }}
        onConfirm={() => {
          if (pendingDeleteSessionId) {
            onDeleteSession(pendingDeleteSessionId);
          }
          setPendingDeleteSessionId(null);
        }}
      />

      <ConfirmDangerDialog
        open={confirmRemoveOpen}
        title={`Remove ${activeGame.title}?`}
        description="This removes the game and all of its recorded playtime sessions from Playlog."
        confirmLabel="Remove game"
        onCancel={() => {
          setConfirmRemoveOpen(false);
        }}
        onConfirm={() => {
          onRemoveGame(activeGame.id);
          setConfirmRemoveOpen(false);
          onBackToLibrary();
        }}
      />
    </div>
  );
}
