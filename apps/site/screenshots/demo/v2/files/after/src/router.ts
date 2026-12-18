import type { IncomingMessage } from 'node:http';

import { accountOf, keyOf } from './auth/api-key.ts';
import type { Config } from './config.ts';
import { hit } from './rate-limit.ts';
import { createEntry, listEntries } from './routes/entries.ts';
import { health } from './routes/health.ts';

/** What a handler gets: the caller's account (for `/v1`) and the parsed body. */
export interface Context {
  readonly req: IncomingMessage;
  readonly account?: string;
  readonly body?: unknown;
}

/** What a handler answers. */
export interface Reply {
  readonly status: number;
  readonly body: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export type Handler = (ctx: Context) => Reply;

const routes: Record<string, Handler> = {
  'GET /health': health,
  'GET /v1/entries': listEntries,
  'POST /v1/entries': createEntry,
};

/**
 * The client a request counts against: its API key when the key is known, otherwise its IP address.
 * An unknown key counts against the IP, so guessing keys does not open a fresh budget per guess.
 */
const clientOf = (req: IncomingMessage, config: Config): string =>
  config.apiKeys.has(keyOf(req)) ? `key:${keyOf(req)}` : `ip:${req.socket.remoteAddress ?? 'unknown'}`;

/** Under `/v1`: limits the rate per client and checks the API key. Then finds the route and runs the handler. */
export const route = (req: IncomingMessage, body: unknown, config: Config, now: number = Date.now()): Reply => {
  const path = new URL(req.url ?? '/', 'http://local').pathname;
  if (path.startsWith('/v1/')) {
    const verdict = hit(clientOf(req, config), config.rateLimit, now);
    if (!verdict.allowed) {
      return {
        status: 429,
        body: { error: 'too many requests' },
        headers: { 'retry-after': String(verdict.retryAfter) },
      };
    }
  }
  const handler = routes[`${req.method} ${path}`];
  if (!handler) return { status: 404, body: { error: 'not found' } };
  if (!path.startsWith('/v1/')) return handler({ req, body });
  const account = accountOf(req, config);
  if (!account) return { status: 401, body: { error: 'API key missing or unknown' } };
  return handler({ req, account, body });
};
