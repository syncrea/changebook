import type { IncomingMessage } from 'node:http';

import type { Config } from '../config.ts';

/** The API key in `Authorization: Bearer <key>`, or `''` when there is none. */
export const keyOf = (req: IncomingMessage): string => {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
};

/** The account an API key belongs to, or `undefined` when the request has none or an unknown one. */
export const accountOf = (req: IncomingMessage, config: Config): string | undefined => config.apiKeys.get(keyOf(req));
