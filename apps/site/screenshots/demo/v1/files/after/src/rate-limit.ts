/** Length of one rate-limit window. */
export const WINDOW_MS = 60_000;

/** Requests one client may make per window. */
export const LIMIT = 100;

/** The verdict for one request: allowed, or refused with the seconds until the window resets. */
export type Verdict = { readonly allowed: true } | { readonly allowed: false; readonly retryAfter: number };

interface Window {
  start: number;
  count: number;
}

const windows = new Map<string, Window>();
let lastSweep = 0;

/** Drops the windows that have ended, at most once per window, so the map does not grow with every client ever seen. */
const sweep = (now: number): void => {
  if (now - lastSweep < WINDOW_MS) return;
  lastSweep = now;
  for (const [client, window] of windows) if (now - window.start >= WINDOW_MS) windows.delete(client);
};

/**
 * Counts one request for `client` in a fixed window of {@link WINDOW_MS} that starts with its first request,
 * and refuses it once the client has made {@link LIMIT} in that window.
 */
export const hit = (client: string, now: number = Date.now()): Verdict => {
  sweep(now);
  let window = windows.get(client);
  if (!window || now - window.start >= WINDOW_MS) {
    window = { start: now, count: 0 };
    windows.set(client, window);
  }
  if (window.count >= LIMIT) {
    return { allowed: false, retryAfter: Math.ceil((window.start + WINDOW_MS - now) / 1000) };
  }
  window.count++;
  return { allowed: true };
};

/** Forgets every client; for tests. */
export const reset = (): void => {
  windows.clear();
  lastSweep = 0;
};
