import type { ApiEvent } from '@changebook/format/contract';

/**
 * Where the server's services announce what happened (add-api D8). The events module implements it and
 * streams the events; without it, nothing is announced.
 */
export interface EventSink {
  readonly emit: (event: ApiEvent) => void;
}

/** The injection token of the {@link EventSink}. */
export const EVENT_SINK = Symbol('EVENT_SINK');

/** An {@link EventSink} that drops every event. */
export const noEvents: EventSink = { emit: () => undefined };

/** An {@link EventSink} that keeps every event in `into`, for specs. */
export const recordEvents = (into: ApiEvent[]): EventSink => ({
  emit: (event) => {
    into.push(event);
  },
});
