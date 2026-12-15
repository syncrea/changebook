import type { ApiEvent } from '@changebook/format/contract';

/** How long a browser waits before it reconnects a dropped stream. */
export const RETRY_MS = 3000;
/** A comment line goes out this often, so proxies keep the stream open. */
export const KEEP_ALIVE_MS = 25_000;
/** Open streams per client address. */
export const STREAMS_PER_ADDRESS = 20;

/** The headers of an event stream. */
export const EVENT_STREAM_HEADERS = {
  'content-type': 'text/event-stream; charset=utf-8',
  'cache-control': 'no-cache, no-transform',
  'x-accel-buffering': 'no',
  'x-content-type-options': 'nosniff',
} as const;

/** One server-sent event: named by its type, the rest as JSON data (the contract's `apiEventSchema`). */
export const sseFrame = ({ type, ...data }: ApiEvent): string =>
  `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
