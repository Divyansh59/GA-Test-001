import type {
  AppSettings,
  GameRecord,
  SessionRecord,
  TrackerSnapshot,
  TrackerState,
} from '../shared/types';
import { EventBus } from './events';
import { matchForegroundGame } from './matching';
import { addActiveTimeToBuckets, getLocalUtcOffsetMinutes } from './time-buckets';

export const DEFAULT_CHECKPOINT_INTERVAL_MS = 30_000;

export const DEFAULT_SETTINGS: AppSettings = {
  idleThresholdMs: 300_000,
  pollIntervalMs: 2_000,
  minSessionMs: 15_000,
  coalesceGapMs: 60_000,
  maxTickDeltaMs: 30_000,
  launchOnStartup: false,
  minimizeToTray: true,
  adapterMode: 'auto',
};

export interface TrackerEngineOptions {
  games: readonly GameRecord[];
  settings: AppSettings;
  events?: EventBus;
  checkpointIntervalMs?: number;
  utcOffsetMinutes?: (timestampMs: number) => number;
  createId?: () => string;
}

export interface TrackerStatus {
  state: TrackerState;
  activeGame: GameRecord | null;
  activeSession: SessionRecord | null;
}

function cloneSession(session: SessionRecord): SessionRecord {
  return {
    ...session,
    dailyBuckets: { ...session.dailyBuckets },
  };
}

function defaultIdGenerator(): () => string {
  let seq = 0;
  return () => {
    seq += 1;
    const rand = Math.floor(Math.random() * 1_000_000)
      .toString(36)
      .padStart(4, '0');
    return `sess_${Date.now().toString(36)}_${seq.toString(36)}_${rand}`;
  };
}

/**
 * Pure helper recovering unclosed sessions left behind after an unexpected crash (AC-09).
 * Finalizes each `active` session at its `lastCheckpointAtMs` with status `recovered`.
 */
export function recoverUnclosedSessions(sessions: readonly SessionRecord[]): {
  sessions: SessionRecord[];
  recoveredCount: number;
} {
  let recoveredCount = 0;
  const next = sessions.map((session) => {
    if (session.status !== 'active') {
      return cloneSession(session);
    }
    recoveredCount += 1;
    return {
      ...cloneSession(session),
      endedAtMs: session.lastCheckpointAtMs,
      status: 'recovered' as const,
    };
  });
  return { sessions: next, recoveredCount };
}

/**
 * Deterministic active-playtime tracking state machine (AC-02 through AC-09).
 * Contains zero Electron, Node, or DOM imports.
 */
export class TrackerEngine {
  readonly events: EventBus;

  private games: GameRecord[];
  private settings: AppSettings;
  private readonly checkpointIntervalMs: number;
  private readonly utcOffsetMinutes: (timestampMs: number) => number;
  private readonly createId: () => string;

  private state: TrackerState = 'stopped';
  private activeGame: GameRecord | null = null;
  private activeSession: SessionRecord | null = null;
  private lastTickAtMs: number | null = null;
  private graceStartedAtMs: number | null = null;

  constructor(options: TrackerEngineOptions) {
    this.games = [...options.games];
    this.settings = { ...options.settings };
    this.events = options.events ?? new EventBus();
    this.checkpointIntervalMs = options.checkpointIntervalMs ?? DEFAULT_CHECKPOINT_INTERVAL_MS;
    this.utcOffsetMinutes = options.utcOffsetMinutes ?? getLocalUtcOffsetMinutes;
    this.createId = options.createId ?? defaultIdGenerator();
  }

  getStatus(): TrackerStatus {
    return {
      state: this.state,
      activeGame: this.activeGame ? { ...this.activeGame } : null,
      activeSession: this.activeSession ? cloneSession(this.activeSession) : null,
    };
  }

  setGames(games: readonly GameRecord[]): void {
    this.games = [...games];
    this.events.emit('library:updated', { gameCount: this.games.length });
  }

  setSettings(settings: AppSettings): void {
    this.settings = { ...settings };
  }

  /** Processes one foreground/idle snapshot tick and returns the updated tracker status. */
  tick(snapshot: TrackerSnapshot): TrackerStatus {
    const matchedGame = matchForegroundGame(this.games, snapshot.foregroundExePath);
    const prevTickAtMs = this.lastTickAtMs;

    if (prevTickAtMs !== null) {
      const deltaMs = snapshot.timestampMs - prevTickAtMs;
      if (deltaMs < 0) {
        // Ignore backwards clock skew without corrupting active time.
        this.lastTickAtMs = snapshot.timestampMs;
        return this.getStatus();
      }
      if (deltaMs > this.settings.maxTickDeltaMs) {
        // Sleep/hibernate gap (AC-06): close open session at last observed tick, then re-evaluate fresh.
        if (this.activeSession) {
          this.finalizeCurrentSession(this.graceStartedAtMs ?? prevTickAtMs);
        }
        this.lastTickAtMs = snapshot.timestampMs;
        this.evaluateFreshStart(snapshot, matchedGame);
        return this.getStatus();
      }
    }

    const deltaMs = prevTickAtMs === null ? 0 : snapshot.timestampMs - prevTickAtMs;
    this.lastTickAtMs = snapshot.timestampMs;

    if (!this.activeSession || !this.activeGame) {
      this.evaluateFreshStart(snapshot, matchedGame);
      return this.getStatus();
    }

    const currentGame = this.activeGame;
    const isSameGame = matchedGame !== null && matchedGame.id === currentGame.id;
    const idleThreshold = this.getIdleThresholdMs(currentGame);
    const isIdle = snapshot.idleDurationMs >= idleThreshold;

    switch (this.state) {
      case 'active':
        this.stepFromActive(snapshot, currentGame, matchedGame, isSameGame, isIdle, deltaMs);
        break;
      case 'idle-paused':
        this.stepFromIdlePaused(snapshot, currentGame, matchedGame, isSameGame, isIdle, deltaMs);
        break;
      case 'focus-lost-grace':
        this.stepFromFocusLostGrace(snapshot, currentGame, matchedGame, isSameGame, isIdle);
        break;
      case 'manual-paused':
        this.stepFromManualPaused(snapshot, currentGame, matchedGame, isSameGame, isIdle);
        break;
      case 'stopped':
        this.evaluateFreshStart(snapshot, matchedGame);
        break;
    }

    return this.getStatus();
  }

  /** Cleanly closes any open session (e.g., on graceful shutdown). */
  flush(timestampMs: number): SessionRecord | null {
    if (!this.activeSession) {
      return null;
    }
    const endMs = this.graceStartedAtMs ?? this.lastTickAtMs ?? timestampMs;
    return this.finalizeCurrentSession(endMs);
  }

  private getIdleThresholdMs(game: GameRecord): number {
    return game.idleThresholdOverrideMs ?? this.settings.idleThresholdMs;
  }

  private evaluateFreshStart(snapshot: TrackerSnapshot, matchedGame: GameRecord | null): void {
    if (!matchedGame || snapshot.isTrackingPaused) {
      return;
    }
    const idleThreshold = this.getIdleThresholdMs(matchedGame);
    if (snapshot.idleDurationMs >= idleThreshold) {
      return;
    }
    const session: SessionRecord = {
      id: this.createId(),
      gameId: matchedGame.id,
      startedAtMs: snapshot.timestampMs,
      endedAtMs: null,
      lastCheckpointAtMs: snapshot.timestampMs,
      activeMs: 0,
      idleExcludedMs: 0,
      dailyBuckets: {},
      status: 'active',
    };
    this.activeGame = { ...matchedGame };
    this.activeSession = session;
    this.state = 'active';
    this.graceStartedAtMs = null;
    this.events.emit('session:started', {
      session: cloneSession(session),
      game: { ...matchedGame },
    });
  }

  private stepFromActive(
    snapshot: TrackerSnapshot,
    currentGame: GameRecord,
    matchedGame: GameRecord | null,
    isSameGame: boolean,
    isIdle: boolean,
    deltaMs: number,
  ): void {
    const session = this.activeSession;
    if (!session) {
      return;
    }

    if (snapshot.isTrackingPaused) {
      this.state = 'manual-paused';
      this.graceStartedAtMs = null;
      return;
    }

    if (!isSameGame) {
      if (matchedGame) {
        this.finalizeCurrentSession(snapshot.timestampMs);
        this.evaluateFreshStart(snapshot, matchedGame);
        return;
      }
      this.state = 'focus-lost-grace';
      this.graceStartedAtMs = snapshot.timestampMs;
      return;
    }

    if (isIdle) {
      session.idleExcludedMs += deltaMs;
      this.state = 'idle-paused';
      this.events.emit('session:idle', {
        session: cloneSession(session),
        game: { ...currentGame },
      });
      return;
    }

    if (deltaMs > 0) {
      const startMs = snapshot.timestampMs - deltaMs;
      const offset = this.utcOffsetMinutes(startMs);
      session.activeMs += deltaMs;
      session.dailyBuckets = addActiveTimeToBuckets(
        session.dailyBuckets,
        startMs,
        snapshot.timestampMs,
        offset,
      );
      if (snapshot.timestampMs - session.lastCheckpointAtMs >= this.checkpointIntervalMs) {
        session.lastCheckpointAtMs = snapshot.timestampMs;
        this.events.emit('session:checkpoint', { session: cloneSession(session) });
      }
      this.events.emit('session:tick', {
        session: cloneSession(session),
        game: { ...currentGame },
        state: this.state,
        activeDeltaMs: deltaMs,
      });
    }
  }

  private stepFromIdlePaused(
    snapshot: TrackerSnapshot,
    currentGame: GameRecord,
    matchedGame: GameRecord | null,
    isSameGame: boolean,
    isIdle: boolean,
    deltaMs: number,
  ): void {
    const session = this.activeSession;
    if (!session) {
      return;
    }

    if (snapshot.isTrackingPaused) {
      this.state = 'manual-paused';
      this.graceStartedAtMs = null;
      return;
    }

    if (!isSameGame) {
      if (matchedGame) {
        this.finalizeCurrentSession(snapshot.timestampMs);
        this.evaluateFreshStart(snapshot, matchedGame);
        return;
      }
      this.state = 'focus-lost-grace';
      this.graceStartedAtMs = snapshot.timestampMs;
      return;
    }

    if (isIdle) {
      session.idleExcludedMs += deltaMs;
      return;
    }

    this.state = 'active';
    this.events.emit('session:resumed', {
      session: cloneSession(session),
      game: { ...currentGame },
    });
  }

  private stepFromFocusLostGrace(
    snapshot: TrackerSnapshot,
    currentGame: GameRecord,
    matchedGame: GameRecord | null,
    isSameGame: boolean,
    isIdle: boolean,
  ): void {
    const session = this.activeSession;
    if (!session) {
      return;
    }
    const graceStart = this.graceStartedAtMs ?? snapshot.timestampMs;

    if (isSameGame) {
      this.graceStartedAtMs = null;
      if (snapshot.isTrackingPaused) {
        this.state = 'manual-paused';
        return;
      }
      if (isIdle) {
        this.state = 'idle-paused';
        return;
      }
      this.state = 'active';
      this.events.emit('session:resumed', {
        session: cloneSession(session),
        game: { ...currentGame },
      });
      return;
    }

    if (matchedGame) {
      this.finalizeCurrentSession(graceStart);
      this.evaluateFreshStart(snapshot, matchedGame);
      return;
    }

    if (snapshot.timestampMs - graceStart >= this.settings.coalesceGapMs) {
      this.finalizeCurrentSession(graceStart);
    }
  }

  private stepFromManualPaused(
    snapshot: TrackerSnapshot,
    currentGame: GameRecord,
    matchedGame: GameRecord | null,
    isSameGame: boolean,
    isIdle: boolean,
  ): void {
    const session = this.activeSession;
    if (!session || snapshot.isTrackingPaused) {
      return;
    }

    if (isSameGame) {
      if (isIdle) {
        this.state = 'idle-paused';
        return;
      }
      this.state = 'active';
      this.events.emit('session:resumed', {
        session: cloneSession(session),
        game: { ...currentGame },
      });
      return;
    }

    this.finalizeCurrentSession(snapshot.timestampMs);
    this.evaluateFreshStart(snapshot, matchedGame);
  }

  private finalizeCurrentSession(endedAtMs: number): SessionRecord | null {
    const session = this.activeSession;
    this.activeSession = null;
    this.activeGame = null;
    this.state = 'stopped';
    this.graceStartedAtMs = null;

    if (!session) {
      return null;
    }

    if (session.activeMs < this.settings.minSessionMs) {
      this.events.emit('session:discarded', {
        sessionId: session.id,
        gameId: session.gameId,
        activeMs: session.activeMs,
      });
      return null;
    }

    const completed: SessionRecord = {
      ...cloneSession(session),
      endedAtMs: Math.max(endedAtMs, session.startedAtMs),
      lastCheckpointAtMs: Math.max(session.lastCheckpointAtMs, endedAtMs),
      status: 'completed',
    };
    this.events.emit('session:ended', { session: cloneSession(completed) });
    return completed;
  }
}
