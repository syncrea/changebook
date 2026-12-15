import { Logger, Module } from '@nestjs/common';

import type { ServerConfig } from '../../lib/env.js';
import { SERVER_CONFIG } from '../server-config.js';
import { BundlesController } from './bundles.controller.js';
import { BUNDLE_STORE, openBundleStore, type BundleStore } from './store.js';
import { VersionsController } from './versions.controller.js';

/** Bundles and versions on disk (add-api D1, D2, D4, D7, D11); exports the store for comments and reviews. */
@Module({
  controllers: [BundlesController, VersionsController],
  providers: [
    {
      provide: BUNDLE_STORE,
      inject: [SERVER_CONFIG],
      useFactory: (config: ServerConfig): Promise<BundleStore> => {
        const logger = new Logger('BundleStore');
        return openBundleStore(config.dataDir, {
          warn: (message) => logger.warn(message),
        });
      },
    },
  ],
  exports: [BUNDLE_STORE],
})
export class BundlesModule {}
