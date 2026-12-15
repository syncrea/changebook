import { Module, type DynamicModule } from '@nestjs/common';

import type { ServerConfig } from '../lib/env.js';
import type { AuthTuning } from './auth/auth.config.js';
import { AuthModule } from './auth/auth.module.js';
import { BundlesModule } from './bundles/bundles.module.js';
import { CommentsModule } from './comments/comments.module.js';
import type { EventHub } from './events/event-hub.js';
import { EventsModule } from './events/events.module.js';
import { HealthController } from './health/health.controller.js';
import { MetaController } from './meta/meta.controller.js';
import { ServerConfigModule } from './server-config.js';

/** The server's root module. */
@Module({})
export class AppModule {
  static register(
    config: ServerConfig,
    events: EventHub,
    auth: AuthTuning = {},
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ServerConfigModule.register(config, events),
        AuthModule.forRoot({
          dataDir: config.dataDir,
          passphrase: config.passphrase,
          trustProxy: config.trustProxy,
          ...auth,
        }),
        EventsModule.forRoot(events),
        BundlesModule,
        CommentsModule,
      ],
      controllers: [MetaController, HealthController],
    };
  }
}
