import type { ApiEvent } from '@changebook/format/contract';

import type { EventSink } from '../../lib/event-sink.js';

/** The in-process {@link EventSink} the services announce to; the event streams and the review waits listen. */
export interface EventHub extends EventSink {
  /** Adds a listener; returns the function that removes it. */
  readonly on: (listener: (event: ApiEvent) => void) => () => void;
}

/** The injection token of the {@link EventHub} (the same object is the `EVENT_SINK`). */
export const EVENT_HUB = Symbol('EVENT_HUB');

/** An {@link EventHub}; `also` hears every event too (a spec's recorder). */
export const createEventHub = (also?: EventSink): EventHub => {
  const listeners = new Set<(event: ApiEvent) => void>();
  return {
    emit: (event) => {
      also?.emit(event);
      for (const listener of [...listeners]) listener(event);
    },
    on: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
