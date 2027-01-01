import { useMemo } from 'react';
import { computePlaytimeSummary, formatDateKey, getLocalUtcOffsetMinutes } from '../../core';
import type { GameRecord, SessionRecord } from '../../shared/types';
import type { PlaylogClientSnapshot } from '../api/client';
import { BarChart, type BarChartDatum } from '../components/BarChart';
import { Duration } from '../components/Duration';
import { EmptyState } from '../components/EmptyState';
import { formatRelativeTime, formatSourceLabel } from '../utils/format';

const MS_DAY = 86_400_000;

interface OverviewViewProps {
  snapshot: PlaylogClientSnapshot;
  nowMs: number;
  onTogglePause: () => void;
  onOpenLibrary: () => void;
  onSelectGame: (gameId: string) => void;
  onQuickStartDemo: (gameId: string) => void;
  onStopDemo: () => void;
  onToggleDemoIdle: () => void;
}

function mergeSessions(saved: readonly SessionRecord[], active: SessionRecord | null): SessionRecord[] {
  if (!active) {
    return [...saved];
  }
  const hasActive = saved.some((s) => s.id === active.id);
  if (!hasActive) {
    return [active, ...saved];
  }
  return saved.map((s) => (s.id === active.id ? active : s));
}

function getWeekdayLabel(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString(undefined, { weekday: 'short' });
}

export function OverviewView({
  snapshot,
  nowMs,
  onTogglePause,
  onOpenLibrary,
  onSelectGame,
  onQuickStartDemo,
  onStopDemo,
  onToggleDemoIdle,
}: OverviewViewProps) {
  const { database, tracker, adapterMode, isTrackingPaused, isSimulatingIdle } = snapshot;
  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );

  const offset = getLocalUtcOffsetMinutes(nowMs);
  const summary = useMemo(
    () => computePlaytimeSummary(allSessions, nowMs, offset),
    [allSessions, nowMs, offset],
  );

  const chartData = useMemo<BarChartDatum[]>(() => {
    const bucketTotals = new Map<string, number>();
    for (const session of allSessions) {
      for (const [dateKey, ms] of Object.entries(session.dailyBuckets)) {
        bucketTotals.set(dateKey, (bucketTotals.get(dateKey) ?? 0) + ms);
      }
    }
    const items: BarChartDatum[] = [];
    for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
      const ts = nowMs - daysAgo * MS_DAY;
      const key = formatDateKey(ts, offset);
      items.push({
        key,
        label: daysAgo === 0 ? 'Today' : getWeekdayLabel(ts),
        valueMs: bucketTotals.get(key) ?? 0,
        isToday: daysAgo === 0,
      });
    }
    return items;
  }, [allSessions, nowMs, offset]);

  const recentGames = useMemo(() => {
    const totalsByGame = new Map<string, { activeMs: number; lastPlayedMs: number | null }>();
    for (const session of allSessions) {
      const prev = totalsByGame.get(session.gameId) ?? { activeMs: 0, lastPlayedMs: null };
      const candidateEnd = session.endedAtMs ?? session.lastCheckpointAtMs;
      totalsByGame.set(session.gameId, {
        activeMs: prev.activeMs + session.activeMs,
        lastPlayedMs:
          prev.lastPlayedMs === null ? candidateEnd : Math.max(prev.lastPlayedMs, candidateEnd),
      });
    }
    const items: Array<{ game: GameRecord; activeMs: number; lastPlayedMs: number | null }> =
      database.games.map((game) => {
        const stats = totalsByGame.get(game.id) ?? { activeMs: 0, lastPlayedMs: null };
        return { game, activeMs: stats.activeMs, lastPlayedMs: stats.lastPlayedMs };
      });
    items.sort((a, b) => (b.lastPlayedMs ?? 0) - (a.lastPlayedMs ?? 0));
    return items.slice(0, 5);
  }, [database.games, allSessions]);

  const activeGame = tracker.activeGame;
  const activeSession = tracker.activeSession;
  const stateLabel =
    tracker.state === 'active'
      ? 'Tracking active play'
      : tracker.state === 'idle-paused'
        ? 'Paused — idle detected'
        : tracker.state === 'manual-paused'
          ? 'Tracking paused'
          : tracker.state === 'focus-lost-grace'
            ? 'Paused — unfocused'
            : 'No active session';

  const stateTone =
    tracker.state === 'active'
      ? 'active'
      : tracker.state === 'idle-paused' ||
          tracker.state === 'manual-paused' ||
          tracker.state === 'focus-lost-grace'
        ? 'idle'
        : 'stopped';

  return (
    <div className="view-stack" data-testid="overview-view">
      <header className="view-header">
        <div>
          <h1 className="view-title">Overview</h1>
          <p className="view-subtitle">Active playtime only — idle and away periods excluded.</p>
        </div>
        <button
          type="button"
          id="toggle-tracking-btn"
          data-testid="toggle-tracking-btn"
          className="btn btn-secondary"
          onClick={onTogglePause}
        >
          {isTrackingPaused ? 'Resume tracking' : 'Pause tracking'}
        </button>
      </header>

      <section className="spotlight surface" aria-label="Now playing" data-testid="spotlight-card">
        {activeGame && activeSession ? (
          <div className="spotlight-content">
            <div className="spotlight-meta">
              <div className="status-row">
                <span className={`status-dot status-dot-${stateTone}`} aria-hidden="true" />
                <span className="status-text" data-testid="tracker-state-label">
                  {stateLabel}
                </span>
                <span className="source-tag">{formatSourceLabel(activeGame.source)}</span>
              </div>
              <h2 className="spotlight-game-title">{activeGame.title}</h2>
              <p className="spotlight-sub">
                Idle excluded: <Duration ms={activeSession.idleExcludedMs} />
              </p>
            </div>

            <div className="spotlight-right">
              <div className="spotlight-timer" data-testid="live-session-timer">
                <Duration ms={activeSession.activeMs} mode="clock" />
              </div>
              {adapterMode === 'demo' ? (
                <div className="demo-inline-actions">
                  <button
                    type="button"
                    data-testid="demo-toggle-idle-btn"
                    className="btn btn-ghost btn-sm"
                    onClick={onToggleDemoIdle}
                  >
                    {isSimulatingIdle ? 'Return active' : 'Simulate idle'}
                  </button>
                  <button
                    type="button"
                    data-testid="demo-stop-btn"
                    className="btn btn-ghost btn-sm"
                    onClick={onStopDemo}
                  >
                    End session
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="spotlight-empty">
            <div>
              <div className="status-row">
                <span className={`status-dot status-dot-${stateTone}`} aria-hidden="true" />
                <span className="status-text" data-testid="tracker-state-label">
                  {stateLabel}
                </span>
              </div>
              <h2 className="spotlight-game-title">Ready to track</h2>
              <p className="spotlight-sub">
                Launch any installed game to start counting active playtime automatically.
              </p>
            </div>
            <div className="spotlight-actions">
              {adapterMode === 'demo' && database.games[0] ? (
                <button
                  type="button"
                  data-testid="demo-start-btn"
                  className="btn btn-primary"
                  onClick={() => {
                    const first = database.games[0];
                    if (first) {
                      onQuickStartDemo(first.id);
                    }
                  }}
                >
                  Simulate {database.games[0].title}
                </button>
              ) : null}
              <button
                type="button"
                data-testid="overview-open-library-btn"
                className="btn btn-secondary"
                onClick={onOpenLibrary}
              >
                Browse library
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="metrics-strip" aria-label="Playtime summary">
        <div className="metric-card surface">
          <span className="metric-label">Active today</span>
          <span className="metric-value" data-testid="metric-active-today">
            <Duration ms={summary.activeTodayMs} />
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Last 7 days</span>
          <span className="metric-value" data-testid="metric-active-week">
            <Duration ms={summary.activeWeekMs} />
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Sessions today</span>
          <span className="metric-value tabular" data-testid="metric-sessions-today">
            {summary.sessionsToday}
          </span>
        </div>
        <div className="metric-card surface">
          <span className="metric-label">Games tracked</span>
          <span className="metric-value tabular" data-testid="metric-games-tracked">
            {database.games.length}
          </span>
        </div>
      </section>

      <section className="overview-grid">
        <div className="surface section-panel">
          <div className="panel-header">
            <h2 className="panel-title">7-day activity</h2>
            <span className="panel-meta">Active time</span>
          </div>
          <BarChart
            data={chartData}
            testId="overview-7day-chart"
            ariaLabel="Active playtime over the last 7 days"
          />
        </div>

        <div className="surface section-panel">
          <div className="panel-header">
            <h2 className="panel-title">Recently played</h2>
            <button type="button" className="btn-link" onClick={onOpenLibrary}>
              View all
            </button>
          </div>
          {recentGames.length === 0 ? (
            <EmptyState
              title="No games yet"
              description="Scan your installed games or add a custom executable to begin."
              actionLabel="Open library"
              actionTestId="empty-open-library-btn"
              onAction={onOpenLibrary}
            />
          ) : (
            <ul className="recent-list" data-testid="recent-games-list">
              {recentGames.map(({ game, activeMs, lastPlayedMs }) => (
                <li key={game.id}>
                  <button
                    type="button"
                    className="recent-row"
                    data-testid={`recent-game-${game.id}`}
                    onClick={() => {
                      onSelectGame(game.id);
                    }}
                  >
                    <div className="recent-row-left">
                      <span className="recent-title">{game.title}</span>
                      <span className="recent-meta">
                        <span className="source-tag">{formatSourceLabel(game.source)}</span>
                        <span>{formatRelativeTime(lastPlayedMs, nowMs)}</span>
                      </span>
                    </div>
                    <span className="recent-duration">
                      <Duration ms={activeMs} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
