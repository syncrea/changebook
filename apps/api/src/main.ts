import { messageOf } from '@changebook/format';

import { readConfig, startServer } from './server.js';

/** How long requests in flight may take to finish after a termination signal. */
const SHUTDOWN_GRACE_MS = 5000;

const start = async (): Promise<void> => {
  const config = readConfig(process.env);
  if (!config.ok) {
    process.stderr.write(`changebook api: ${config.error}\n`);
    process.exitCode = 1;
    return;
  }
  const server = await startServer(config.value);
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS).unref();
      server.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
};

start().catch((error: unknown) => {
  process.stderr.write(`changebook api: cannot start: ${messageOf(error)}\n`);
  process.exit(1);
});
