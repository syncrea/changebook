import { InjectionToken } from '@angular/core';

/** What the API client calls to reach the server: `fetch`, or the mock API's fake of it (`mock/mock-api.ts`). */
export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

/** The fetch the API client uses. Replace it (`provideMockApi`) to run the web without a server. */
export const API_FETCH = new InjectionToken<FetchLike>('API_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => fetch(input, init),
});

/** The part of an `EventSource` the event service uses. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (event: Event) => void): void;
  close(): void;
}

/** Opens the event stream (`GET /api/events`). Replace it (`provideMockApi`) to run without a server. */
export const EVENT_SOURCE = new InjectionToken<
  (url: string) => EventSourceLike
>('EVENT_SOURCE', {
  providedIn: 'root',
  factory: () => (url) => new EventSource(url, { withCredentials: true }),
});
