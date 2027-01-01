import type { GameRecord, SessionRecord, TrackerState } from '../shared/types';

/** Typed domain events emitted by the Playlog core engine. */
export interface PlaylogEventMap {
  'session:started': { session: SessionRecord; game: GameRecord };
  'session:tick': { session: SessionRecord; game: GameRecord; state: TrackerState; activeDeltaMs: number };
  'session:idle': { session: SessionRecord; game: GameRecord };
  'session:resumed': { session: SessionRecord; game: GameRecord };
  'session:checkpoint': { session: SessionRecord };
  'session:ended': { session: SessionRecord };
  'session:discarded': { sessionId: string; gameId: string; activeMs: number };
  'library:updated': { gameCount: number };
}

export type PlaylogEventName = keyof PlaylogEventMap;
export type PlaylogEventHandler<K extends PlaylogEventName> = (payload: PlaylogEventMap[K]) => void;

/** Minimal typed EventBus allowing plugins and UI layers to subscribe without coupling. */
export class EventBus {
  private readonly listeners = new Map<PlaylogEventName, Set<(payload: never) => void>>();

  on<K extends PlaylogEventName>(event: K, handler: PlaylogEventHandler<K>): () => void {
    let handlers = this.listeners.get(event);
    if (!handlers) {
      handlers = new Set();
      this.listeners.set(event, handlers);
    }
    const stored = handler as (payload: never) => void;
    handlers.add(stored);
    return () => {
      handlers.delete(stored);
    };
  }

  emit<K extends PlaylogEventName>(event: K, payload: PlaylogEventMap[K]): void {
    const handlers = this.listeners.get(event);
    if (!handlers || handlers.size === 0) {
      return;
    }
    // Iterate over a snapshot so unsubscribing inside a handler never skips subsequent listeners.
    for (const handler of [...handlers]) {
      handler(payload as never);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
