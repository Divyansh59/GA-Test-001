import { useMemo, useState } from 'react';
import type { PlayShelfClientSnapshot } from '../api/client';
import { ConfirmDangerDialog } from '../components/ConfirmDangerDialog';
import { Duration } from '../components/Duration';
import { TicketStub } from '../components/TicketStub';
import { formatDayHeading } from '../utils/format';
import { mergeSessions } from '../utils/sessions';

interface SessionsViewProps {
  snapshot: PlayShelfClientSnapshot;
  nowMs: number;
  onSelectGame: (gameId: string) => void;
  onDeleteSession: (sessionId: string) => void;
}

/**
 * Sessions — a quiet memory journal grouped chronologically by day with perforated ticket stubs.
 */
export function SessionsView({
  snapshot,
  nowMs,
  onSelectGame,
  onDeleteSession,
}: SessionsViewProps) {
  const { database, tracker } = snapshot;
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const gamesById = useMemo(
    () => new Map(database.games.map((g) => [g.id, g])),
    [database.games],
  );

  const groupedDays = useMemo(() => {
    const all = mergeSessions(database.sessions, tracker.activeSession).sort(
      (a, b) => b.startedAtMs - a.startedAtMs,
    );
    const groups = new Map<
      string,
      { heading: string; totalActiveMs: number; sessions: typeof all }
    >();
    for (const session of all) {
      const heading = formatDayHeading(session.startedAtMs, nowMs);
      const dayKey = new Date(session.startedAtMs).toDateString();
      const group = groups.get(dayKey) ?? { heading, totalActiveMs: 0, sessions: [] };
      group.totalActiveMs += session.activeMs;
      group.sessions.push(session);
      groups.set(dayKey, group);
    }
    return [...groups.entries()].map(([key, value]) => ({ key, ...value }));
  }, [database.sessions, tracker.activeSession, nowMs]);

  return (
    <div className="journal-page" data-testid="sessions-view">
      <div className="journal-inner">
        <header className="journal-header">
          <div>
            <span className="story-chapter">Memory journal</span>
            <h1 className="journal-title">Sessions</h1>
          </div>
          <p className="journal-subtitle">
            Every play session filed by day, with idle time already torn off the stub.
          </p>
        </header>

        {groupedDays.length === 0 ? (
          <div className="journal-empty">
            <svg width="72" height="44" viewBox="0 0 72 44" fill="none" aria-hidden="true">
              <path
                d="M6 10H66V34H6V10Z"
                stroke="var(--hairline-strong)"
                strokeWidth="1.6"
                strokeDasharray="4 4"
              />
              <circle cx="6" cy="22" r="4" fill="var(--room-bg)" stroke="var(--hairline-strong)" strokeWidth="1.5" />
              <circle cx="66" cy="22" r="4" fill="var(--room-bg)" stroke="var(--hairline-strong)" strokeWidth="1.5" />
            </svg>
            <p className="journal-empty-title">No stubs collected yet.</p>
            <p className="journal-empty-desc">
              Launch any tracked game and your first session ticket will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="journal-days">
            {groupedDays.map((group) => (
              <section key={group.key} className="journal-day-group">
                <div className="journal-day-head">
                  <h2 className="journal-day-title">{group.heading}</h2>
                  <span className="journal-day-total tabular">
                    <Duration ms={group.totalActiveMs} />
                  </span>
                </div>
                <div className="ticket-stack">
                  {group.sessions.map((session) => (
                    <TicketStub
                      key={session.id}
                      session={session}
                      game={gamesById.get(session.gameId)}
                      testId={`session-row-${session.id}`}
                      deleteTestId={`delete-session-${session.id}`}
                      onSelectGame={onSelectGame}
                      onDelete={(sessionId) => {
                        setPendingDeleteId(sessionId);
                      }}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      <ConfirmDangerDialog
        open={pendingDeleteId !== null}
        title="Delete this session?"
        description="This permanently removes the session ticket from your journal and updates your playtime totals."
        confirmLabel="Delete session"
        onCancel={() => {
          setPendingDeleteId(null);
        }}
        onConfirm={() => {
          if (pendingDeleteId) {
            onDeleteSession(pendingDeleteId);
          }
          setPendingDeleteId(null);
        }}
      />
    </div>
  );
}
