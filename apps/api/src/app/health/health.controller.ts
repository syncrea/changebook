import { Controller, Get } from '@nestjs/common';

import { Public } from '../auth/authenticated.js';

import type { z } from 'zod';

import type { healthAnswerSchema } from '@changebook/format/contract';

/** `GET /api/health`: the process answers (no credential needed; the image's health check). */
@Public()
@Controller('health')
export class HealthController {
  @Get()
  health(): z.infer<typeof healthAnswerSchema> {
    return { ok: true };
  }
}
