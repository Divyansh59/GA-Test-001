import { ArrowRight, Pause, Play, Square } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { computePlaytimeSummary, getLocalUtcOffsetMinutes } from '../../core';
import type { PlayShelfClientSnapshot } from '../api/client';
import { Duration } from '../components/Duration';
import { FlipClock } from '../components/FlipClock';
import { GameCase } from '../components/GameCase';
import { PlayShelfMark } from '../components/PlayShelfMark';
import {
  getGameSourceLabel,
  getGameToneIndex,
  getOfficialHeroUrl,
  getOfficialLogoUrl,
} from '../utils/artwork-display';
import { formatRelativeTime } from '../utils/format';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

interface OverviewViewProps {
  snapshot: PlayShelfClientSnapshot;
  nowMs: number;
  motionPaused: boolean;
  showDevControls: boolean;
  onTogglePause: () => void;
  onOpenLibrary: () => void;
  onOpenStats: () => void;
  onSelectGame: (gameId: string) => void;
  onQuickStartDemo: (gameId: string) => void;
  onStopDemo: () => void;
  onToggleDemoIdle: () => void;
}

/**
 * Home — "The Collector's Shelf".
 * Opens edge-to-edge with the current or last played game's official key art, logo, and giant
 * split-flap flip-clock timer, resting above a physical walnut shelf of tilting upright game cases.
 */
export function OverviewView({
  snapshot,
  nowMs,
  motionPaused,
  showDevControls,
  onTogglePause,
  onOpenLibrary,
  onOpenStats,
  onSelectGame,
  onQuickStartDemo,
  onStopDemo,
  onToggleDemoIdle,
}: OverviewViewProps) {
  const { database, tracker, adapterMode, isTrackingPaused, isSimulatingIdle } = snapshot;
  const heroArtRef = useRef<HTMLDivElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);

  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );
  const statsMap = useMemo(() => aggregateByGame(allSessions), [allSessions]);
  const offset = getLocalUtcOffsetMinutes(nowMs);
  const summary = useMemo(
    () => computePlaytimeSummary(allSessions, nowMs, offset),
    [allSessions, nowMs, offset],
  );

  const shelfGames = useMemo(() => {
    const items = database.games
      .filter((g) => !g.excluded)
      .map((game) => {
        const stats = statsMap.get(game.id);
        return {
          game,
          activeMs: stats?.activeMs ?? 0,
          lastPlayedMs: stats?.lastPlayedMs ?? null,
        };
      });
    items.sort((a, b) => (b.lastPlayedMs ?? 0) - (a.lastPlayedMs ?? 0));
    return items.slice(0, 6);
  }, [database.games, statsMap]);

  const activeGame = tracker.activeGame;
  const activeSession = tracker.activeSession;
  const featuredGame = activeGame ?? shelfGames[0]?.game ?? database.games[0] ?? null;
  const featuredStats = featuredGame ? statsMap.get(featuredGame.id) : undefined;
  const heroUrl = featuredGame ? getOfficialHeroUrl(featuredGame) : null;
  const logoUrl = featuredGame ? getOfficialLogoUrl(featuredGame) : null;
  const toneIdx = featuredGame ? getGameToneIndex(featuredGame.id) : 0;

  const isLive = tracker.state === 'active';
  const isPaused =
    tracker.state === 'idle-paused' ||
    tracker.state === 'manual-paused' ||
    tracker.state === 'focus-lost-grace';

  const stateLabel =
    tracker.state === 'active'
      ? 'Tracking active play'
      : tracker.state === 'idle-paused'
        ? 'Paused — idle detected'
        : tracker.state === 'manual-paused'
          ? 'Tracking paused'
          : tracker.state === 'focus-lost-grace'
            ? 'Paused — unfocused'
            : 'Last played on shelf';

  const clockMs = activeSession
    ? activeSession.activeMs
    : (featuredStats?.activeMs ?? 0);

  // Multi-layer scroll parallax (paused automatically while playing, hidden, or reduced motion).
  useEffect(() => {
    if (motionPaused) {
      if (heroArtRef.current) {
        heroArtRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
      if (heroStageRef.current) {
        heroStageRef.current.style.transform = 'translate3d(0, 0, 0)';
      }
      return;
    }

    let rafId = 0;
    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const y = Math.min(window.scrollY, 420);
        if (heroArtRef.current) {
          heroArtRef.current.style.transform = `translate3d(0, ${Math.round(y * 0.24)}px, 0) scale(1.04)`;
        }
        if (heroStageRef.current) {
          heroStageRef.current.style.transform = `translate3d(0, ${Math.round(y * 0.08)}px, 0)`;
        }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, [motionPaused]);

  return (
    <div className="home-view" data-testid="overview-view">
      {/* Edge-to-edge cinematic hero */}
      <section className="hero-stage" data-testid="spotlight-card" aria-label="Featured game">
        <div
          ref={heroArtRef}
          className={`hero-backdrop${heroUrl ? '' : ` sleeve-tone-${toneIdx}`}`}
          aria-hidden="true"
        >
          {heroUrl ? (
            <img src={heroUrl} alt="" className="hero-backdrop-img" />
          ) : null}
        </div>
        <div className="hero-vignette" aria-hidden="true" />

        <div ref={heroStageRef} className="hero-foreground">
          <div className="hero-top-meta">
            <span className="hero-eyebrow">
              <span className={`live-dot live-dot-${isLive ? 'active' : isPaused ? 'idle' : 'stopped'}`} aria-hidden="true" />
              <span data-testid="tracker-state-label">{stateLabel}</span>
            </span>
            {featuredGame ? (
              <span className="hero-source-note">{getGameSourceLabel(featuredGame.source)}</span>
            ) : null}
          </div>

          <div className="hero-center-band">
            <div className="hero-identity">
              {featuredGame ? (
                logoUrl ? (
                  <>
                    <img src={logoUrl} alt={featuredGame.title} className="hero-official-logo" />
                    <h1 className="sr-only">{featuredGame.title}</h1>
                  </>
                ) : (
                  <h1 className="hero-display-title">{featuredGame.title}</h1>
                )
              ) : (
                <h1 className="hero-display-title">Your shelf awaits.</h1>
              )}

              <p className="hero-lead">
                {featuredGame ? (
                  activeSession ? (
                    <>
                      Session running ·{' '}
                      <span className="tabular">
                        <Duration ms={activeSession.idleExcludedMs} />
                      </span>{' '}
                      idle excluded
                    </>
                  ) : (
                    <>
                      Last played {formatRelativeTime(featuredStats?.lastPlayedMs ?? null, nowMs)} ·{' '}
                      <button type="button" className="quiet-inline-link" onClick={onOpenStats}>
                        <span className="tabular">
                          <Duration ms={summary.activeTodayMs} />
                        </span>{' '}
                        today
                      </button>
                    </>
                  )
                ) : (
                  'Scan your installed Steam, GOG, Epic, or Xbox games to fill your collection.'
                )}
              </p>

              <div className="hero-actions">
                <button
                  type="button"
                  id="toggle-tracking-btn"
                  data-testid="toggle-tracking-btn"
                  className="collector-btn collector-btn-primary"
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

                {featuredGame ? (
                  <button
                    type="button"
                    className="collector-btn collector-btn-ghost"
                    onClick={() => {
                      onSelectGame(featuredGame.id);
                    }}
                  >
                    <span>Open case</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="collector-btn collector-btn-ghost"
                    onClick={onOpenLibrary}
                  >
                    <span>Open Library</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                )}

                {adapterMode === 'demo' && showDevControls ? (
                  activeSession ? (
                    <>
                      <button
                        type="button"
                        data-testid="demo-toggle-idle-btn"
                        className="collector-btn collector-btn-quiet"
                        onClick={onToggleDemoIdle}
                      >
                        {isSimulatingIdle ? 'Return active' : 'Simulate idle'}
                      </button>
                      <button
                        type="button"
                        data-testid="demo-stop-btn"
                        className="collector-btn collector-btn-quiet"
                        onClick={onStopDemo}
                      >
                        <Square size={12} aria-hidden="true" />
                        <span>End</span>
                      </button>
                    </>
                  ) : database.games[0] ? (
                    <button
                      type="button"
                      data-testid="demo-start-btn"
                      className="collector-btn collector-btn-quiet"
                      onClick={() => {
                        const first = database.games[0];
                        if (first) {
                          onQuickStartDemo(first.id);
                        }
                      }}
                    >
                      <Play size={12} aria-hidden="true" />
                      <span>Simulate play</span>
                    </button>
                  ) : null
                ) : null}
              </div>
            </div>

            {featuredGame ? (
              <div className="hero-clock-wrap">
                <span className="hero-clock-caption">
                  {activeSession ? 'Active session' : 'Total time logged'}
                </span>
                <FlipClock
                  ms={clockMs}
                  isLive={isLive}
                  isPaused={isPaused}
                  testId="live-session-timer"
                />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Physical Collector's Shelf of upright tilting game cases */}
      <section className="shelf-section" aria-label="On your shelf">
        <div className="shelf-header-row">
          <div className="shelf-heading-group">
            <h2 className="shelf-heading">On your shelf</h2>
            <span className="shelf-summary-line">
              <span className="tabular" data-testid="metric-games-tracked">
                {database.games.length}
              </span>{' '}
              collected ·{' '}
              <span className="tabular" data-testid="metric-active-today">
                <Duration ms={summary.activeTodayMs} />
              </span>{' '}
              today ·{' '}
              <span className="tabular" data-testid="metric-active-week">
                <Duration ms={summary.activeWeekMs} />
              </span>{' '}
              this week
            </span>
          </div>

          <button type="button" className="quiet-link" onClick={onOpenLibrary}>
            <span>Browse full library</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>

        {shelfGames.length === 0 ? (
          <div className="shelf-empty">
            <PlayShelfMark size={48} badge className="shelf-empty-mark" />
            <p className="shelf-empty-title">No cases on the shelf yet.</p>
            <p className="shelf-empty-desc">
              Head to Library to scan Steam, GOG, Epic, and Xbox or add a standalone executable.
            </p>
            <button
              type="button"
              className="collector-btn collector-btn-primary"
              data-testid="empty-open-library-btn"
              onClick={onOpenLibrary}
            >
              Scan installed games
            </button>
          </div>
        ) : (
          <div className="shelf-stage">
            <div className="shelf-cases" data-testid="recent-games-list">
              {shelfGames.map(({ game, activeMs, lastPlayedMs }, idx) => (
                <GameCase
                  key={game.id}
                  game={game}
                  activeMs={activeMs}
                  subtitle={formatRelativeTime(lastPlayedMs, nowMs)}
                  isLive={activeGame?.id === game.id && isLive}
                  testId={`recent-game-${game.id}`}
                  variant="shelf"
                  rankIndex={idx}
                  onClick={() => {
                    onSelectGame(game.id);
                  }}
                />
              ))}
            </div>
            <div className="walnut-ledge" aria-hidden="true">
              <div className="walnut-ledge-top" />
              <div className="walnut-ledge-face" />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
