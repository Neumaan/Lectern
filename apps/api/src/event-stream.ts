import type { ConsumerLimits } from "@acme/config";

type EventSnapshot<TState> = {
  readonly cursor: number;
  readonly state: TState;
};

type EventUpdate<TState> = {
  readonly cursor: number;
  readonly state: TState;
};

type EventRecovery<TState> =
  | { readonly kind: "reset"; readonly snapshot: EventSnapshot<TState> }
  | { readonly kind: "events"; readonly events: readonly EventUpdate<TState>[] };

export type EventStateSource<TState> = {
  snapshot(): EventSnapshot<TState>;
  publish(nextState: TState): EventUpdate<TState>;
  readFrom(lastCursor: number | undefined): EventRecovery<TState>;
  subscribe(listener: (event: EventUpdate<TState>) => void): () => void;
};

function resolveRecovery<TState>(
  snapshot: EventSnapshot<TState>,
  history: readonly EventUpdate<TState>[],
  lastCursor: number | undefined,
): EventRecovery<TState> {
  if (lastCursor === undefined || lastCursor > snapshot.cursor) {
    return { kind: "reset", snapshot };
  }
  if (lastCursor === snapshot.cursor) return { kind: "events", events: [] };
  const oldest = history[0];
  if (oldest === undefined || lastCursor < oldest.cursor - 1) {
    return { kind: "reset", snapshot };
  }
  return { kind: "events", events: history.filter((entry) => entry.cursor > lastCursor) };
}

/**
 * Keeps the last `maxHistory` updates for reconnecting clients, as `limitsFor("eventStream")` sets it within
 * `limitsBounds.eventReplayHistory`. An older cursor gets the current snapshot instead.
 */
export function createEventStateSource<TState>(
  initialState: TState,
  options: ConsumerLimits["eventStream"] & { readonly initialCursor?: number },
): EventStateSource<TState> {
  const { maxHistory } = options;
  let cursor = options.initialCursor ?? 0;
  let state = initialState;
  const history: EventUpdate<TState>[] = [];
  const listeners = new Set<(event: EventUpdate<TState>) => void>();

  return {
    snapshot: () => ({ cursor, state }),
    publish(nextState) {
      cursor += 1;
      state = nextState;
      const update: EventUpdate<TState> = { cursor, state };
      history.push(update);
      if (history.length > maxHistory) history.splice(0, history.length - maxHistory);
      for (const listener of listeners) listener(update);
      return update;
    },
    readFrom: (lastCursor) => resolveRecovery({ cursor, state }, history, lastCursor),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
