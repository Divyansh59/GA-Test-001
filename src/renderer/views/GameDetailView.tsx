import { ArrowLeft, ImagePlus, Link2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDateKey, getLocalUtcOffsetMinutes } from '../../core';
import type { ArtworkSlot } from '../../shared/artwork-types';
import type { GameSource } from '../../shared/types';
import type { PlayShelfClientSnapshot } from '../api/client';
import { ConfirmDangerDialog } from '../components/ConfirmDangerDialog';
import { Duration } from '../components/Duration';
import { TicketStub } from '../components/TicketStub';
import {
  getGameSourceLabel,
  getGameToneIndex,
  getOfficialHeroUrl,
  getOfficialLogoUrl,
} from '../utils/artwork-display';
import { formatDurationCompact, formatRelativeTime } from '../utils/format';
import { mergeSessions } from '../utils/sessions';

const MS_DAY = 86_400_000;

interface GameDetailViewProps {
  snapshot: PlayShelfClientSnapshot;
  nowMs: number;
  selectedGameId: string | null;
  onBackToLibrary: () => void;
  onUpdateGame: (
    gameId: string,
    patch: Partial<{
      excluded: boolean;
      idleThresholdOverrideMs: number | null;
      notes: string;
      tags: string[];
    }>,
  ) => void;
  onDeleteSession: (sessionId: string) => void;
  onRemoveGame: (gameId: string) => void;
  onSetManualArtworkMatch: (
    gameId: string,
    overrideSource: GameSource | 'igdb',
    overrideStoreId: string,
  ) => Promise<void>;
  onOverrideArtworkSlotFile: (gameId: string, slot: ArtworkSlot) => Promise<void>;
}

/**
 * Game Detail — opened when pulling a physical case off the shelf or selecting from Library.
 * Displays edge-to-edge official hero art, logo, total time, 14-day bar readout, session stubs,
 * per-game tracking overrides, notes, Fix Match controls, and guarded Remove Game.
 */
export function GameDetailView({
  snapshot,
  nowMs,
  selectedGameId,
  onBackToLibrary,
  onUpdateGame,
  onDeleteSession,
  onRemoveGame,
  onSetManualArtworkMatch,
  onOverrideArtworkSlotFile,
}: GameDetailViewProps) {
  const { database, tracker } = snapshot;
  const game =
    database.games.find((g) => g.id === selectedGameId) ?? database.games[0] ?? null;

  const [notesDrafts, setNotesDrafts] = useState<Record<string, string>>({});
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [confirmRemoveGame, setConfirmRemoveGame] = useState(false);

  const [showFixMatch, setShowFixMatch] = useState(false);
  const [matchSource, setMatchSource] = useState<GameSource | 'igdb'>('steam');
  const [matchStoreId, setMatchStoreId] = useState('');
  const [matchStatus, setMatchStatus] = useState<string | null>(null);

  const allSessions = useMemo(
    () => mergeSessions(database.sessions, tracker.activeSession),
    [database.sessions, tracker.activeSession],
  );

  const gameSessions = useMemo(() => {
    if (!game) {
      return [];
    }
    return allSessions
      .filter((s) => s.gameId === game.id)
      .sort((a, b) => b.startedAtMs - a.startedAtMs);
  }, [allSessions, game]);

  const totalActiveMs = useMemo(
    () => gameSessions.reduce((sum, s) => sum + s.activeMs, 0),
    [gameSessions],
  );
  const totalIdleMs = useMemo(
    () => gameSessions.reduce((sum, s) => sum + s.idleExcludedMs, 0),
    [gameSessions],
  );
  const lastPlayedMs = gameSessions[0]?.endedAtMs ?? gameSessions[0]?.startedAtMs ?? null;

  const offset = getLocalUtcOffsetMinutes(nowMs);
  const chart14 = useMemo(() => {
    const bucketTotals = new Map<string, number>();
    for (const s of gameSessions) {
      for (const [k, ms] of Object.entries(s.dailyBuckets)) {
        bucketTotals.set(k, (bucketTotals.get(k) ?? 0) + ms);
      }
    }
    const items: Array<{ key: string; label: string; valueMs: number }> = [];
    for (let ago = 13; ago >= 0; ago -= 1) {
      const ts = nowMs - ago * MS_DAY;
      const key = formatDateKey(ts, offset);
      items.push({
        key,
        label: ago === 0 ? 'Today' : new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        valueMs: bucketTotals.get(key) ?? 0,
      });
    }
    return items;
  }, [gameSessions, nowMs, offset]);
  const maxChartMs = Math.max(...chart14.map((d) => d.valueMs), 1);

  if (!game) {
    return (
      <div className="page-container" data-testid="game-detail-view">
        <button type="button" className="quiet-link" onClick={onBackToLibrary}>
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Library</span>
        </button>
        <div className="shelf-empty">
          <p className="shelf-empty-title">No game selected.</p>
          <p className="shelf-empty-desc">Pull a case from the shelf to inspect its sessions.</p>
        </div>
      </div>
    );
  }

  const heroUrl = getOfficialHeroUrl(game);
  const logoUrl = getOfficialLogoUrl(game);
  const toneIdx = getGameToneIndex(game.id);
  const notesValue = notesDrafts[game.id] ?? game.notes;
  const idleOverrideMinutes = game.idleThresholdOverrideMs
    ? String(Math.round(game.idleThresholdOverrideMs / 60_000))
    : 'global';

  const handleSaveNotes = () => {
    onUpdateGame(game.id, { notes: notesValue });
    setSavedNoticeId(game.id);
  };

  const handleApplyFixMatch = async () => {
    if (!matchStoreId.trim()) {
      setMatchStatus('Enter a numeric store ID (for example, Steam AppID 1091500).');
      return;
    }
    setMatchStatus('Fetching official artwork…');
    try {
      await onSetManualArtworkMatch(game.id, matchSource, matchStoreId.trim());
      setMatchStatus('Manual match applied.');
    } catch {
      setMatchStatus('Could not fetch artwork for that ID.');
    }
  };

  return (
    <div className="detail-page" data-testid="game-detail-view">
      {/* Edge-to-edge hero banner */}
      <section className="detail-hero">
        <div className={`detail-hero-bg${heroUrl ? '' : ` sleeve-tone-${toneIdx}`}`} aria-hidden="true">
          {heroUrl ? <img src={heroUrl} alt="" className="hero-backdrop-img" /> : null}
        </div>
        <div className="hero-vignette" aria-hidden="true" />

        <div className="detail-hero-inner">
          <button type="button" className="quiet-link detail-back-btn" onClick={onBackToLibrary}>
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to shelf</span>
          </button>

          <div className="detail-hero-main">
            <div>
              <span className="hero-source-note">{getGameSourceLabel(game.source)}</span>
              {logoUrl ? (
                <>
                  <img src={logoUrl} alt={game.title} className="detail-official-logo" />
                  <h1 className="sr-only">{game.title}</h1>
                </>
              ) : (
                <h1 className="detail-title">{game.title}</h1>
              )}
              <p className="detail-sub">
                Last played {formatRelativeTime(lastPlayedMs, nowMs)} ·{' '}
                {game.excluded ? 'Excluded from tracking' : 'Tracked automatically'}
              </p>
            </div>

            <div className="detail-stat-line">
              <div className="detail-stat">
                <span className="detail-stat-val tabular" data-testid="detail-total-active">
                  <Duration ms={totalActiveMs} />
                </span>
                <span className="detail-stat-lbl">Active</span>
              </div>
              <div className="detail-stat">
                <span className="detail-stat-val tabular" data-testid="detail-idle-excluded">
                  <Duration ms={totalIdleMs} />
                </span>
                <span className="detail-stat-lbl">Idle cut</span>
              </div>
              <div className="detail-stat">
                <span className="detail-stat-val tabular" data-testid="detail-session-count">
                  {gameSessions.length}
                </span>
                <span className="detail-stat-lbl">Sessions</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="detail-body">
        <div className="detail-main-col">
          {/* 14-day compact horizontal timeline */}
          <section className="detail-section">
            <h2 className="editorial-subtitle">Last 14 days</h2>
            <div className="mini-14-chart" data-testid="detail-14day-chart">
              {chart14.map((day) => {
                const pct = day.valueMs > 0 ? Math.max(8, Math.round((day.valueMs / maxChartMs) * 100)) : 2;
                return (
                  <div key={day.key} className="mini-14-col" title={`${day.label}: ${formatDurationCompact(day.valueMs)}`}>
                    <div className={`mini-14-bar mini-level-${Math.round(pct / 10) * 10}`} />
                  </div>
                );
              })}
            </div>
          </section>

          {/* Session tickets for this game */}
          <section className="detail-section" data-testid="session-log-table">
            <h2 className="editorial-subtitle">Session history</h2>
            {gameSessions.length === 0 ? (
              <p className="shelf-empty-desc">No sessions recorded for {game.title} yet.</p>
            ) : (
              <div className="ticket-stack">
                {gameSessions.map((session) => (
                  <TicketStub
                    key={session.id}
                    session={session}
                    game={game}
                    testId={`session-row-${session.id}`}
                    deleteTestId={`delete-session-${session.id}`}
                    onDelete={(sessionId) => {
                      setPendingDeleteSessionId(sessionId);
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Quiet right column: notes, tracking override, Fix Match */}
        <aside className="detail-side-col">
          <section className="detail-side-block">
            <h2 className="editorial-subtitle">Notes</h2>
            <textarea
              className="collector-textarea"
              data-testid="game-notes-input"
              rows={4}
              value={notesValue}
              placeholder="Write a quick memory, loadout note, or goal…"
              onChange={(event) => {
                setNotesDrafts((prev) => ({ ...prev, [game.id]: event.target.value }));
                setSavedNoticeId(null);
              }}
            />
            <div className="detail-side-actions">
              <button
                type="button"
                className="collector-btn collector-btn-primary"
                data-testid="save-game-notes-btn"
                onClick={handleSaveNotes}
              >
                Save note
              </button>
              {savedNoticeId === game.id ? (
                <span className="quiet-saved-hint" data-testid="notes-saved-hint">
                  Saved
                </span>
              ) : null}
            </div>
          </section>

          <section className="detail-side-block">
            <h2 className="editorial-subtitle">Tracking</h2>
            <label className="field-label">
              <span>Idle timeout override</span>
              <select
                className="quiet-select full-width"
                data-testid="game-idle-override"
                value={idleOverrideMinutes}
                onChange={(event) => {
                  const val = event.target.value;
                  onUpdateGame(game.id, {
                    idleThresholdOverrideMs: val === 'global' ? null : Number(val) * 60_000,
                  });
                }}
              >
                <option value="global">Use global setting</option>
                <option value="2">2 minutes</option>
                <option value="5">5 minutes</option>
                <option value="10">10 minutes</option>
                <option value="15">15 minutes</option>
                <option value="30">30 minutes</option>
              </select>
            </label>

            <label className="quiet-checkbox-row">
              <input
                type="checkbox"
                checked={game.excluded}
                onChange={(event) => {
                  onUpdateGame(game.id, { excluded: event.target.checked });
                }}
              />
              <span>Exclude from tracking &amp; shelf</span>
            </label>
          </section>

          <section className="detail-side-block">
            <div className="side-head-row">
              <h2 className="editorial-subtitle">Official artwork</h2>
              <button
                type="button"
                className="quiet-inline-link"
                onClick={() => {
                  setShowFixMatch((prev) => !prev);
                }}
              >
                <Link2 size={13} aria-hidden="true" />
                <span>Fix match</span>
              </button>
            </div>

            {showFixMatch ? (
              <div className="fix-match-panel">
                <select
                  className="quiet-select full-width"
                  aria-label="Artwork source"
                  value={matchSource}
                  onChange={(event) => {
                    setMatchSource(event.target.value as GameSource | 'igdb');
                  }}
                >
                  <option value="steam">Steam AppID</option>
                  <option value="gog">GOG product ID</option>
                  <option value="igdb">IGDB game ID</option>
                </select>
                <input
                  type="text"
                  className="collector-input mono-input"
                  placeholder="e.g. 1091500"
                  value={matchStoreId}
                  onChange={(event) => {
                    setMatchStoreId(event.target.value);
                  }}
                />
                <button
                  type="button"
                  className="collector-btn collector-btn-ghost"
                  onClick={() => {
                    void handleApplyFixMatch();
                  }}
                >
                  Apply &amp; fetch
                </button>
                {matchStatus ? <p className="quiet-status-line">{matchStatus}</p> : null}
              </div>
            ) : null}

            <div className="slot-override-row">
              {(['cover', 'hero', 'logo', 'icon'] as ArtworkSlot[]).map((slot) => (
                <button
                  key={slot}
                  type="button"
                  className="slot-chip-btn"
                  onClick={() => {
                    void onOverrideArtworkSlotFile(game.id, slot);
                  }}
                >
                  <ImagePlus size={12} aria-hidden="true" />
                  <span>{slot}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="detail-side-block">
            <button
              type="button"
              className="collector-btn collector-btn-danger-quiet"
              data-testid="remove-game-btn"
              onClick={() => {
                setConfirmRemoveGame(true);
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Remove from library</span>
            </button>
          </section>
        </aside>
      </div>

      <ConfirmDangerDialog
        open={pendingDeleteSessionId !== null}
        title="Delete this session?"
        description="This permanently removes the session ticket from your history."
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
        open={confirmRemoveGame}
        title={`Remove ${game.title}?`}
        description="Removing a game also deletes its saved playtime sessions from your local database."
        confirmLabel="Remove game"
        onCancel={() => {
          setConfirmRemoveGame(false);
        }}
        onConfirm={() => {
          onRemoveGame(game.id);
          setConfirmRemoveGame(false);
          onBackToLibrary();
        }}
      />
    </div>
  );
}
