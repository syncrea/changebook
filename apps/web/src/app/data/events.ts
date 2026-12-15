import { DestroyRef, inject, Injectable } from '@angular/core';
import {
  apiEventSchema,
  apiPaths,
  type ApiEvent,
  type ApiEventType,
} from '@changebook/format/contract';
import { filter, Observable, share, Subject } from 'rxjs';

import { EVENT_SOURCE, type EventSourceLike } from './transport';

/** Every event name of the stream (the SSE `event:` field is the event's `type`). */
export const API_EVENT_TYPES: readonly ApiEventType[] =
  apiEventSchema.options.map((option) => option.shape.type.value);

/** An event of the stream from its name and its data (JSON without `type`), or `undefined` when it does not fit. */
export const parseApiEvent = (
  type: string,
  data: string,
): ApiEvent | undefined => {
  let payload: unknown;
  try {
    payload = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (typeof payload !== 'object' || payload === null) return undefined;
  const parsed = apiEventSchema.safeParse({ ...payload, type });
  return parsed.success ? parsed.data : undefined;
};

/** What the stream says: an event, or that it is connected again after a break (refetch what is shown, D11). */
export type StreamSignal =
  | { readonly kind: 'event'; readonly event: ApiEvent }
  | { readonly kind: 'reconnected' };

/**
 * The server's event stream (add-web D11): one `EventSource` for the whole app, opened on the first subscriber
 * and closed after the last. The browser reconnects by itself; after a reconnect, {@link ApiEvents.reconnected}
 * fires so pages refetch what they show.
 */
@Injectable({ providedIn: 'root' })
export class ApiEvents {
  readonly #open = inject(EVENT_SOURCE);

  /** Every signal of the stream. */
  readonly signals: Observable<StreamSignal> = new Observable<StreamSignal>(
    (subscriber) => {
      const source: EventSourceLike = this.#open(apiPaths.events);
      let broken = false;
      for (const type of API_EVENT_TYPES)
        source.addEventListener(type, (message) => {
          const event = parseApiEvent(
            type,
            String((message as MessageEvent).data),
          );
          if (event !== undefined) subscriber.next({ kind: 'event', event });
        });
      source.addEventListener('error', () => {
        broken = true;
      });
      source.addEventListener('open', () => {
        if (broken) subscriber.next({ kind: 'reconnected' });
        broken = false;
      });
      return () => source.close();
    },
  ).pipe(share());

  /** The events of the given types, while `destroyRef` lives (the caller's injection context by default). */
  on(
    types: readonly ApiEventType[],
    destroyRef: DestroyRef = inject(DestroyRef),
  ): Observable<ApiEvent | undefined> {
    const out = new Subject<ApiEvent | undefined>();
    const subscription = this.signals
      .pipe(
        filter(
          (signal) =>
            signal.kind === 'reconnected' || types.includes(signal.event.type),
        ),
      )
      .subscribe((signal) =>
        out.next(signal.kind === 'event' ? signal.event : undefined),
      );
    destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      out.complete();
    });
    return out.asObservable();
  }
}
