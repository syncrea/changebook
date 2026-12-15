import { Global, Module, type DynamicModule } from '@nestjs/common';

import type { ServerConfig } from '../lib/env.js';
import { EVENT_SINK, type EventSink } from '../lib/event-sink.js';

/** The injection token of the {@link ServerConfig}. */
export const SERVER_CONFIG = Symbol('SERVER_CONFIG');

/** Provides the configuration and the event sink to every module. */
@Global()
@Module({})
export class ServerConfigModule {
  static register(config: ServerConfig, events: EventSink): DynamicModule {
    return {
      module: ServerConfigModule,
      providers: [
        { provide: SERVER_CONFIG, useValue: config },
        { provide: EVENT_SINK, useValue: events },
      ],
      exports: [SERVER_CONFIG, EVENT_SINK],
    };
  }
}
