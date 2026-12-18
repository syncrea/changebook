import type { RateLimit } from './config.ts';

/** The verdict for one request: allowed, or refused with the seconds until the window resets. */
export type Verdict = { readonly allowed: true } | { readonly allowed: false; readonly retryAfter: number };

interface Window {
  start: number;
  count: number;
}

const windows = new Map<string, Window>();
let lastSweep = 0;

/** Drops the windows that have ended, at most once per window, so the map does not grow with every client ever seen. */
const sweep = (now: number, windowMs: number): void => {
  if (now - lastSweep < windowMs) return;
  lastSweep = now;
  for (const [client, window] of windows) if (now - window.start >= windowMs) windows.delete(client);
};

/**
 * Counts one request for `client` in a fixed window of `windowMs` that starts with its first request,
 * and refuses it once the client has made `limit` requests in that window.
 */
export const hit = (client: string, { limit, windowMs }: RateLimit, now: number = Date.now()): Verdict => {
  sweep(now, windowMs);
  let window = windows.get(client);
  if (!window || now - window.start >= windowMs) {
    window = { start: now, count: 0 };
    windows.set(client, window);
  }
  if (window.count >= limit) {
    return { allowed: false, retryAfter: Math.ceil((window.start + windowMs - now) / 1000) };
  }
  window.count++;
  return { allowed: true };
};

/** Forgets every client; for tests. */
export const reset = (): void => {
  windows.clear();
  lastSweep = 0;
};
