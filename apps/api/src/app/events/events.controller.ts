import {
  Controller,
  Get,
  Inject,
  type OnModuleDestroy,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { apiError as refuse } from '../../lib/api-error.js';
import { AUTH_CONFIG, type AuthConfig } from '../auth/auth.config.js';
import { AuthService } from '../auth/auth.service.js';
import { CurrentCaller, type Caller } from '../auth/caller.js';
import { clientAddress } from '../auth/http.js';
import { EVENT_HUB, type EventHub } from './event-hub.js';
import {
  EVENT_STREAM_HEADERS,
  KEEP_ALIVE_MS,
  RETRY_MS,
  sseFrame,
  STREAMS_PER_ADDRESS,
} from './sse.js';

/**
 * `GET /api/events`: a server-sent event stream of every change (add-api D8), with a keep-alive comment every
 * 25 s. A stream ends when its credential ends (revoked, logged out), at most 20 are open per address.
 */
@Controller('events')
export class EventsController implements OnModuleDestroy {
  readonly #open = new Map<string, number>();
  readonly #ends = new Set<() => void>();

  constructor(
    @Inject(EVENT_HUB) private readonly hub: EventHub,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  @Get()
  stream(
    @CurrentCaller() caller: Caller,
    @Req() request: FastifyRequest,
    @Res() reply: FastifyReply,
  ): void {
    const address = clientAddress(request, this.config.trustProxy === true);
    const open = this.#open.get(address) ?? 0;
    if (open >= STREAMS_PER_ADDRESS)
      throw refuse(429, 'too-many-streams', 'too many open event streams');
    this.#open.set(address, open + 1);
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, EVENT_STREAM_HEADERS);
    raw.write(`retry: ${RETRY_MS}\n\n`);
    let ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      stop();
      clearInterval(keepAlive);
      this.#ends.delete(end);
      const left = (this.#open.get(address) ?? 1) - 1;
      if (left === 0) this.#open.delete(address);
      else this.#open.set(address, left);
      if (!raw.writableEnded) raw.end();
    };
    const valid = (): boolean => {
      if (this.auth.stillValid(caller.credentialId)) return true;
      end();
      return false;
    };
    const stop = this.hub.on((event) => {
      if (valid()) raw.write(sseFrame(event));
    });
    const keepAlive = setInterval(() => {
      if (valid()) raw.write(': keep-alive\n\n');
    }, KEEP_ALIVE_MS);
    this.#ends.add(end);
    raw.on('close', end);
  }

  /** Ends every open stream, so the server can close. */
  onModuleDestroy(): void {
    for (const end of [...this.#ends]) end();
  }
}
