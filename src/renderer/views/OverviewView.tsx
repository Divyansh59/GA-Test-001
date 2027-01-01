import { Activity, CalendarDays, Gamepad2, Pause, Play, Square } from 'lucide-react';
import { useMemo } from 'react';
import { computePlaytimeSummary, formatDateKey, getLocalUtcOffsetMinutes } from '../../core';
import type { PlaylogClientSnapshot } from '../api/client';
import heroBackdrop from '../assets/hero-backdrop.jpg';
import { BarChart, type BarChartDatum } from '../components/BarChart';
import { Duration } from '../components/Duration';
import { EmptyState } from '../components/EmptyState';
import { GameCover } from '../components/GameCover';
import { PlatformBadge } from '../components/PlatformBadge';
import { formatRelativeTime } from '../utils/format';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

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
    const statsMap = aggregateByGame(allSessions);
    const items = database.games.map((game) => {
      const stats = statsMap.get(game.id);
      return {
        game,
        activeMs: stats?.activeMs ?? 0,
        lastPlayedMs: stats?.lastPlayedMs ?? null,
      };
    });
    items.sort((a, b) => (b.lastPlayedMs ?? 0) - (a.lastPlayedMs ?? 0));
    return items.slice(0, 4);
  }, [database.games, allSessions]);

  const activeGame = tracker.activeGame;
  const activeSession = tracker.activeSession;
  const featuredGame = activeGame ?? recentGames[0]?.game ?? null;
  const featuredStats = featuredGame ? aggregateByGame(allSessions).get(featuredGame.id) : undefined;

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
      : tracker.state === 'stopped'
        ? 'stopped'
        : 'idle';

  return (
    <div className="view-stack" data-testid="overview-view">
      <header className="view-header">
        <div>
          <h1 className="view-title">Overview</h1>
          <p className="view-subtitle">
            Active gameplay only — idle &amp; alt-tab time excluded automatically.
          </p>
        </div>
        <button
          type="button"
          id="toggle-tracking-btn"
          data-testid="toggle-tracking-btn"
          className="btn btn-secondary"
          onClick={onTogglePause}
        >
          {isTrackingPaused ? (
            <>
              <Play size={14} aria-hidden="true" />
              <span>Resume tracking</span>
            </>
          ) : (
            <>
              <Pause size={14} aria-hidden="true" />
              <span>Pause tracking</span>
            </>
          )}
        </button>
      </header>

      <section className="bento-top" aria-label="Now playing and summary">
        <article className="hero-card" data-testid="spotlight-card">
          <img src={heroBackdrop} alt="" className="hero-bg-img" aria-hidden="true" />
          <div className="hero-bg-scrim" aria-hidden="true" />

          {activeGame && activeSession ? (
            <>
              <div className="hero-main">
                <div className="hero-identity">
                  <GameCover gameId={activeGame.id} title={activeGame.title} size="lg" />
                  <div className="hero-meta">
                    <div className="hero-badges">
                      <span className={`state-pill state-pill-${stateTone}`}>
                        <span className={`status-dot status-dot-${stateTone}`} aria-hidden="true" />
                        <span data-testid="tracker-state-label">{stateLabel}</span>
                      </span>
                      <PlatformBadge source={activeGame.source} />
                    </div>
                    <h2 className="hero-game-title">{activeGame.title}</h2>
                    <p className="hero-sub">
                      Idle excluded: <strong className="hero-strong"><Duration ms={activeSession.idleExcludedMs} /></strong>
                    </p>
                  </div>
                </div>

                <div className="hero-timer-block">
                  <span className="hero-timer-label">Active session</span>
                  <div className="hero-timer" data-testid="live-session-timer">
                    <Duration ms={activeSession.activeMs} mode="clock" />
                  </div>
                </div>
              </div>

              <div className="hero-footer">
                <div className="hero-stats-inline">
                  <span>
                    Today <strong className="tabular"><Duration ms={summary.activeTodayMs} /></strong>
                  </span>
                  <span>
                    Game total{' '}
                    <strong className="tabular">
                      <Duration ms={featuredStats?.activeMs ?? activeSession.activeMs} />
                    </strong>
                  </span>
                </div>

                <div className="hero-actions">
                  {adapterMode === 'demo' ? (
                    <>
                      <button
                        type="button"
                        data-testid="demo-toggle-idle-btn"
                        className="btn btn-glass btn-sm"
                        onClick={onToggleDemoIdle}
                      >
                        {isSimulatingIdle ? 'Return active' : 'Simulate idle'}
                      </button>
                      <button
                        type="button"
                        data-testid="demo-stop-btn"
                        className="btn btn-glass btn-sm"
                        onClick={onStopDemo}
                      >
                        <Square size={12} aria-hidden="true" />
                        <span>End session</span>
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      onSelectGame(activeGame.id);
                    }}
                  >
                    Open details
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="hero-main">
                <div className="hero-identity">
                  {featuredGame ? (
                    <GameCover gameId={featuredGame.id} title={featuredGame.title} size="lg" />
                  ) : null}
                  <div className="hero-meta">
                    <div className="hero-badges">
                      <span className={`state-pill state-pill-${stateTone}`}>
                        <span className={`status-dot status-dot-${stateTone}`} aria-hidden="true" />
                        <span data-testid="tracker-state-label">{stateLabel}</span>
                      </span>
                      {featuredGame ? <PlatformBadge source={featuredGame.source} /> : null}
                    </div>
                    <h2 className="hero-game-title">
                      {featuredGame ? featuredGame.title : 'Ready to track'}
                    </h2>
                    <p className="hero-sub">
                      Launch any installed game to start tracking active playtime automatically.
                    </p>
                  </div>
                </div>
              </div>

              <div className="hero-footer">
                <div className="hero-stats-inline">
                  {featuredGame ? (
                    <span>
                      Total logged{' '}
                      <strong className="tabular">
                        <Duration ms={featuredStats?.activeMs ?? 0} />
                      </strong>
                    </span>
                  ) : (
                    <span>No games discovered yet</span>
                  )}
                </div>

                <div className="hero-actions">
                  {adapterMode === 'demo' && database.games[0] ? (
                    <button
                      type="button"
                      data-testid="demo-start-btn"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const first = database.games[0];
                        if (first) {
                          onQuickStartDemo(first.id);
                        }
                      }}
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>Simulate {database.games[0].title}</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-testid="overview-open-library-btn"
                    className="btn btn-glass btn-sm"
                    onClick={onOpenLibrary}
                  >
                    Browse library
                  </button>
                </div>
              </div>
            </>
          )}
        </article>

        <div className="bento-kpis">
          <div className="kpi-card bento-card">
            <div>
              <span className="kpi-label">Active today</span>
              <span className="kpi-value" data-testid="metric-active-today">
                <Duration ms={summary.activeTodayMs} />
              </span>
            </div>
            <span className="kpi-icon kpi-icon-mint" aria-hidden="true">
              <Activity size={18} strokeWidth={2} />
            </span>
          </div>

          <div className="kpi-card bento-card">
            <div>
              <span className="kpi-label">Last 7 days</span>
              <span className="kpi-value" data-testid="metric-active-week">
                <Duration ms={summary.activeWeekMs} />
              </span>
            </div>
            <span className="kpi-icon kpi-icon-violet" aria-hidden="true">
              <CalendarDays size={18} strokeWidth={2} />
            </span>
          </div>

          <div className="kpi-card bento-card">
            <div>
              <span className="kpi-label">Games tracked</span>
              <span className="kpi-value tabular" data-testid="metric-games-tracked">
                {database.games.length}
              </span>
            </div>
            <span className="kpi-icon kpi-icon-neutral" aria-hidden="true">
              <Gamepad2 size={18} strokeWidth={2} />
            </span>
          </div>
        </div>
      </section>

      <section className="bento-bottom">
        <div className="bento-card section-panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Last 7 days</h2>
              <span className="panel-meta">Daily active playtime</span>
            </div>
            <span className="chip-static">Active only</span>
          </div>
          <BarChart
            data={chartData}
            testId="overview-7day-chart"
            ariaLabel="Active playtime over the last 7 days"
            emptyActionLabel="Browse library"
            onEmptyAction={onOpenLibrary}
          />
        </div>

        <div className="bento-card section-panel">
          <div className="panel-header">
            <h2 className="panel-title">Recently played</h2>
            <button type="button" className="btn-link" onClick={onOpenLibrary}>
              View library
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
                      <GameCover gameId={game.id} title={game.title} size="sm" />
                      <div className="recent-text">
                        <span className="recent-title">{game.title}</span>
                        <span className="recent-meta">
                          <PlatformBadge source={game.source} compact />
                          <span>{formatRelativeTime(lastPlayedMs, nowMs)}</span>
                        </span>
                      </div>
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
