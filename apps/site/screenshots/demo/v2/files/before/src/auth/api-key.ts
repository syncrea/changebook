import type { IncomingMessage } from 'node:http';

import type { Config } from '../config.ts';

/** The account an API key belongs to, or `undefined` when the request has none or an unknown one. */
export const accountOf = (req: IncomingMessage, config: Config): string | undefined => {
  const header = req.headers.authorization ?? '';
  const key = header.startsWith('Bearer ') ? header.slice(7) : '';
  return config.apiKeys.get(key);
};
