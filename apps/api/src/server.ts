import 'reflect-metadata';

import type { AddressInfo } from 'node:net';

import { AuthService, type IssuedLoginCode } from './app/auth/auth.service.js';
import { createApp, type AppLogs } from './app/create-app.js';
import type { ServerConfig } from './lib/env.js';

export { readConfig, type ServerConfig } from './lib/env.js';

/** A server that listens: where, and how to stop it. */
export interface RunningServer {
  /** The address it answers on (`http://127.0.0.1:4380`; a wildcard host as loopback). */
  readonly url: string;
  /** Stops listening and lets requests in flight finish. */
  readonly close: () => Promise<void>;
  /**
   * A one-time login code that lives `ttlMs` (`changebook serve`'s login link), from the auth service in this
   * process: hashed, for one use and dropped when it ends like the codes of `POST /api/login-codes`.
   */
  readonly loginCode: (ttlMs: number) => IssuedLoginCode;
}

/** Options of {@link startServer}. */
export interface StartOptions {
  /** The framework's log output: all of it (the default), only warnings and errors, or none. */
  readonly logs?: AppLogs;
}

/** The URL of a listening address; a wildcard host is reached on loopback. */
export const urlOfAddress = (address: AddressInfo): string => {
  const host =
    address.address === '0.0.0.0'
      ? '127.0.0.1'
      : address.address === '::'
        ? '::1'
        : address.address;
  return `http://${host.includes(':') ? `[${host}]` : host}:${address.port}`;
};

/**
 * Starts the server with the web's files and listens (add-agent-portability D2): the one entry of `main.ts` (the
 * image) and of `changebook serve` (the npm package). A port in use rejects with the listen error (`EADDRINUSE`).
 */
export const startServer = async (
  config: ServerConfig,
  options: StartOptions = {},
): Promise<RunningServer> => {
  const app = await createApp({
    config,
    ...(options.logs === undefined ? {} : { logs: options.logs }),
  });
  try {
    await app.listen(config.listen.port, config.listen.host);
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
  const address = app.getHttpServer().address() as AddressInfo;
  const auth = app.get(AuthService);
  return {
    url: urlOfAddress(address),
    close: () => app.close(),
    loginCode: (ttlMs) => auth.issueLoginCode(ttlMs),
  };
};
