import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';

import type { ServerConfig } from '../lib/env.js';
import type { EventSink } from '../lib/event-sink.js';
import { ApiErrorFilter } from './api-error.filter.js';
import { AppModule } from './app.module.js';
import type { AuthTuning } from './auth/auth.config.js';
import { ARCHIVE_TYPES } from './bundles/bundles.controller.js';
import { createEventHub } from './events/event-hub.js';
import { serveWeb } from './static/web-files.js';

/** Every route of the server lives under this prefix; outside it only the web's files are served. */
export const API_PREFIX = 'api';

/** JSON bodies are refused beyond this size (add-api D10). */
export const JSON_BODY_BYTES = 1024 * 1024;

/** The framework's log output: everything (`true`), warnings and errors only (`'errors'`), or nothing. */
export type AppLogs = boolean | 'errors';

/** Options of {@link createApp}. */
export interface CreateAppOptions {
  readonly config: ServerConfig;
  /** Hears every event the services announce, besides the event streams (specs record them). */
  readonly events?: EventSink;
  /** The auth part's clock and delay (specs). */
  readonly auth?: AuthTuning;
  /** Framework log output. Off in specs; warnings and errors only under `changebook serve`. */
  readonly logs?: AppLogs;
}

/** Builds the server without starting to listen (specs use `inject`). */
export const createApp = async (
  options: CreateAppOptions,
): Promise<NestFastifyApplication> => {
  const adapter = new FastifyAdapter({
    bodyLimit: JSON_BODY_BYTES,
    trustProxy: options.config.trustProxy,
  });
  // The archive's body reaches its route as the raw stream: the route counts it against the archive limit itself.
  adapter
    .getInstance()
    .addContentTypeParser(ARCHIVE_TYPES, (_request, payload, done) => {
      done(null, payload);
    });
  if (options.config.webDir !== undefined)
    await serveWeb(adapter.getInstance(), options.config.webDir);
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.register(
      options.config,
      createEventHub(options.events),
      options.auth,
    ),
    adapter,
    options.logs === false
      ? { logger: false }
      : options.logs === 'errors'
        ? { logger: ['fatal', 'error', 'warn'] }
        : {},
  );
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new ApiErrorFilter());
  return app;
};
