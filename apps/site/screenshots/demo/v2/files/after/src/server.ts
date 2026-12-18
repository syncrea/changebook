import { createServer } from 'node:http';

import { loadConfig } from './config.ts';
import { route } from './router.ts';

const config = loadConfig();

/** The HTTP server: reads a JSON body, routes, answers JSON. */
export const server = createServer(async (req, res) => {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  const reply = route(req, raw ? JSON.parse(raw) : undefined, config);
  res.writeHead(reply.status, { ...reply.headers, 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
});

if (import.meta.main) server.listen(config.port);
