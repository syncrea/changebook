import { Controller, Get, Inject } from '@nestjs/common';

import {
  API_VERSION,
  FORMATS,
  INDEX_VERSION,
  type MetaAnswer,
} from '@changebook/format';

import pkg from '../../../package.json' with { type: 'json' };
import type { ServerConfig } from '../../lib/env.js';
import { Public } from '../auth/authenticated.js';
import { SERVER_CONFIG } from '../server-config.js';

/**
 * `GET /api/meta`: what the CLI checks itself against (add-api D3), with the server's own limits and the version of
 * the index it serves (lean-version-index). Public: the CLI checks the API version before it has a token, and the
 * answer names only versions, formats and limits.
 */
@Public()
@Controller('meta')
export class MetaController {
  constructor(@Inject(SERVER_CONFIG) private readonly config: ServerConfig) {}

  @Get()
  meta(): MetaAnswer {
    return {
      serverVersion: pkg.version,
      apiVersion: API_VERSION,
      formats: [...FORMATS],
      limits: { ...this.config.limits },
      indexVersion: INDEX_VERSION,
    };
  }
}
