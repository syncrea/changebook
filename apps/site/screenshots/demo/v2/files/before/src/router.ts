import type { IncomingMessage } from 'node:http';

import { accountOf } from './auth/api-key.ts';
import type { Config } from './config.ts';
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
}

export type Handler = (ctx: Context) => Reply;

const routes: Record<string, Handler> = {
  'GET /health': health,
  'GET /v1/entries': listEntries,
  'POST /v1/entries': createEntry,
};

/** Finds the route, checks the API key under `/v1` and runs the handler. */
export const route = (req: IncomingMessage, body: unknown, config: Config): Reply => {
  const path = new URL(req.url ?? '/', 'http://local').pathname;
  const handler = routes[`${req.method} ${path}`];
  if (!handler) return { status: 404, body: { error: 'not found' } };
  if (!path.startsWith('/v1/')) return handler({ req, body });
  const account = accountOf(req, config);
  if (!account) return { status: 401, body: { error: 'API key missing or unknown' } };
  return handler({ req, account, body });
};
