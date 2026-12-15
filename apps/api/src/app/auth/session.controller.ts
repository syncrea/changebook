import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import {
  loginBodySchema,
  type SessionAnswer,
} from '@changebook/format/contract';

import { parseOr400 } from '../../lib/parse.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';
import { AuthService } from './auth.service.js';
import { Public } from './authenticated.js';
import { CurrentCaller, type Caller } from './caller.js';
import { exchangeRefused } from './exchange.js';
import {
  cameOverHttps,
  clearedSessionCookie,
  clientAddress,
  sessionCookie,
} from './http.js';

/** `/api/session`: the web's login, who is calling, logout (add-api D3, D5). */
@Controller('session')
export class SessionController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** Exchanges the passphrase, or a one-time login code (`changebook open`), for the session cookie. */
  @Public()
  @Post()
  @HttpCode(204)
  async login(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    const login = parseOr400(loginBodySchema, body);
    const trust = this.config.trustProxy === true;
    const address = clientAddress(request, trust);
    const issued =
      'code' in login
        ? await this.auth.loginWithCode(login.code, address)
        : await this.auth.login(login.passphrase, address);
    if (!issued.ok) throw exchangeRefused(issued.error, reply);
    void reply.header(
      'set-cookie',
      sessionCookie(issued.value.secret, cameOverHttps(request, trust)),
    );
  }

  /** Who the caller is. */
  @Get()
  who(@CurrentCaller() caller: Caller): SessionAnswer {
    return { kind: caller.kind, name: caller.name };
  }

  /** Ends the caller's session (and clears the cookie); a token caller revokes its own token (`changebook logout`). */
  @Delete()
  @HttpCode(204)
  async logout(
    @CurrentCaller() caller: Caller,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.auth.end(caller.credentialId);
    if (caller.kind === 'session')
      void reply.header(
        'set-cookie',
        clearedSessionCookie(
          cameOverHttps(request, this.config.trustProxy === true),
        ),
      );
  }
}
