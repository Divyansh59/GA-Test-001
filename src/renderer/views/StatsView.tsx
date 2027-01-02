import { useMemo } from 'react';
import { computePlaytimeSummary, formatDateKey, getLocalUtcOffsetMinutes } from '../../core';
import type { PlayShelfClientSnapshot } from '../api/client';
import { CassetteTimeline, type TapeDayDatum } from '../components/CassetteTimeline';
import { Duration } from '../components/Duration';
import { GameCase } from '../components/GameCase';
import { getGameSourceLabel } from '../utils/artwork-display';
import { aggregateByGame, mergeSessions } from '../utils/sessions';

const MS_DAY = 86_400_000;

interface StatsViewProps {
  snapshot: PlayShelfClientSnapshot;
  nowMs: number;
  onSelectGame: (gameId: string) => void;
}

/**
 * Stats — an editorial story you scroll through.
 * Large Fraunces numbers sit directly on warm archival paper bands (zero stat card grids),
 * with a tactile Cassette Tape Timeline for weekly playtime.
 */
export function StatsView({ snapshot, nowMs, onSelectGame }: StatsViewProps) {
  const { database, tracker } = snapshot;
  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );
  const offset = getLocalUtcOffsetMinutes(nowMs);
  const summary = useMemo(
    () => computePlaytimeSummary(allSessions, nowMs, offset),
    [allSessions, nowMs, offset],
  );
  const statsMap = useMemo(() => aggregateByGame(allSessions), [allSessions]);

  const totalActiveMs = useMemo(
    () => allSessions.reduce((sum, s) => sum + s.activeMs, 0),
    [allSessions],
  );
  const totalIdleCutMs = useMemo(
    () => allSessions.reduce((sum, s) => sum + s.idleExcludedMs, 0),
    [allSessions],
  );

  const tapeData = useMemo<TapeDayDatum[]>(() => {
    const totals = new Map<string, number>();
    for (const session of allSessions) {
      for (const [dateKey, ms] of Object.entries(session.dailyBuckets)) {
        totals.set(dateKey, (totals.get(dateKey) ?? 0) + ms);
      }
    }
    const items: TapeDayDatum[] = [];
    for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
      const ts = nowMs - daysAgo * MS_DAY;
      const key = formatDateKey(ts, offset);
      items.push({
        key,
        label:
          daysAgo === 0
            ? 'Today'
            : new Date(ts).toLocaleDateString(undefined, { weekday: 'short' }),
        valueMs: totals.get(key) ?? 0,
        isToday: daysAgo === 0,
      });
    }
    return items;
  }, [allSessions, nowMs, offset]);

  const topGames = useMemo(() => {
    return database.games
      .map((game) => ({
        game,
        activeMs: statsMap.get(game.id)?.activeMs ?? 0,
      }))
      .sort((a, b) => b.activeMs - a.activeMs)
      .slice(0, 4);
  }, [database.games, statsMap]);

  const byStore = useMemo(() => {
    const totals = new Map<string, { label: string; ms: number; count: number }>();
    for (const game of database.games) {
      const key = game.source;
      const current = totals.get(key) ?? { label: getGameSourceLabel(key), ms: 0, count: 0 };
      current.ms += statsMap.get(game.id)?.activeMs ?? 0;
      current.count += 1;
      totals.set(key, current);
    }
    return [...totals.values()].sort((a, b) => b.ms - a.ms);
  }, [database.games, statsMap]);

  return (
    <div className="story-page" data-testid="stats-view">
      {/* Chapter 1: Warm Cream Paper Story Hero */}
      <section className="story-band story-band-cream">
        <svg className="story-doodle story-doodle-right" viewBox="0 0 120 90" fill="none" aria-hidden="true">
          <path d="M12 68C32 18 60 82 104 26" stroke="var(--hairline-strong)" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="4 5" />
          <path d="M88 18L90 25L97 27L90 29L88 36L86 29L79 27L86 25L88 18Z" stroke="var(--retro-marigold)" strokeWidth="1.4" fill="none" />
        </svg>

        <div className="story-inner">
          <span className="story-chapter">Chapter I · All time</span>
          <h1 className="story-headline">
            You&apos;ve spent{' '}
            <em className="story-figure tabular">
              <Duration ms={totalActiveMs} />
            </em>{' '}
            really playing.
          </h1>
          <p className="story-copy">
            Another{' '}
            <strong className="tabular">
              <Duration ms={totalIdleCutMs} />
            </strong>{' '}
            of AFK menus and alt-tabs stayed off the record automatically across{' '}
            <strong className="tabular">{allSessions.length}</strong> recorded sessions.
          </p>

          <div className="story-inline-facts">
            <div>
              <span className="story-fact-num tabular">
                <Duration ms={summary.activeTodayMs} />
              </span>
              <span className="story-fact-lbl">Active today</span>
            </div>
            <div>
              <span className="story-fact-num tabular">
                <Duration ms={summary.activeWeekMs} />
              </span>
              <span className="story-fact-lbl">This week</span>
            </div>
            <div>
              <span className="story-fact-num tabular">{database.games.length}</span>
              <span className="story-fact-lbl">Games on shelf</span>
            </div>
          </div>
        </div>
      </section>

      {/* Chapter 2: Soft Sage Pastel — Cassette Tape Timeline */}
      <section className="story-band story-band-sage">
        <div className="story-inner">
          <span className="story-chapter">Chapter II · This week</span>
          <h2 className="story-subhead">Seven days on tape</h2>
          <p className="story-copy-sm">
            Select any day along the spool to inspect active playtime recorded for that calendar date.
          </p>
          <CassetteTimeline data={tapeData} testId="stats-cassette-timeline" />
        </div>
      </section>

      {/* Chapter 3: Room Walnut Shelf — Most Played */}
      <section className="story-band story-band-room">
        <div className="story-inner">
          <span className="story-chapter-dark">Chapter III · Heavy rotation</span>
          <h2 className="story-subhead-dark">Most loved on the shelf</h2>

          {topGames.length === 0 ? (
            <p className="shelf-empty-desc">No games tracked yet.</p>
          ) : (
            <div className="shelf-stage">
              <div className="shelf-cases">
                {topGames.map(({ game, activeMs }, idx) => (
                  <GameCase
                    key={game.id}
                    game={game}
                    activeMs={activeMs}
                    rankIndex={idx}
                    variant="shelf"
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

          {byStore.length > 0 ? (
            <div className="store-ledger">
              <h3 className="ledger-title">By launcher</h3>
              {byStore.map((entry) => (
                <div key={entry.label} className="ledger-row">
                  <span className="ledger-name">{entry.label}</span>
                  <span className="ledger-count tabular">
                    {entry.count} {entry.count === 1 ? 'game' : 'games'}
                  </span>
                  <span className="ledger-time tabular">
                    <Duration ms={entry.ms} />
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
