import type { GameRecord, SessionRecord, TrackerState } from '../shared/types';

/** Typed domain events emitted by the PlayShelf core engine. */
export interface PlayShelfEventMap {
  'session:started': { session: SessionRecord; game: GameRecord };
  'session:tick': { session: SessionRecord; game: GameRecord; state: TrackerState; activeDeltaMs: number };
  'session:idle': { session: SessionRecord; game: GameRecord };
  'session:resumed': { session: SessionRecord; game: GameRecord };
  'session:checkpoint': { session: SessionRecord };
  'session:ended': { session: SessionRecord };
  'session:discarded': { sessionId: string; gameId: string; activeMs: number };
  'library:updated': { gameCount: number };
}

export type PlayShelfEventName = keyof PlayShelfEventMap;
export type PlayShelfEventHandler<K extends PlayShelfEventName> = (payload: PlayShelfEventMap[K]) => void;

/** Minimal typed EventBus allowing plugins and UI layers to subscribe without coupling. */
export class EventBus {
  private readonly listeners = new Map<PlayShelfEventName, Set<(payload: never) => void>>();

  on<K extends PlayShelfEventName>(event: K, handler: PlayShelfEventHandler<K>): () => void {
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

  emit<K extends PlayShelfEventName>(event: K, payload: PlayShelfEventMap[K]): void {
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
