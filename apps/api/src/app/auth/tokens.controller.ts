import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

import {
  createTokenBodySchema,
  type CreatedToken,
  type TokenList,
} from '@changebook/format/contract';

import { apiError as refuse } from '../../lib/api-error.js';
import { parseOr400 } from '../../lib/parse.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';
import { AuthService } from './auth.service.js';
import { Public } from './authenticated.js';
import { exchangeRefused } from './exchange.js';
import { clientAddress } from './http.js';

/** `/api/tokens`: agents exchange the passphrase for a named token; tokens are listed and revoked (add-api D5). */
@Controller('tokens')
export class TokensController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** A new token for the passphrase, shown this once. */
  @Public()
  @Post()
  @HttpCode(201)
  async create(
    @Body() body: unknown,
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<CreatedToken> {
    const { passphrase, name } = parseOr400(createTokenBodySchema, body);
    const issued = await this.auth.createToken(
      passphrase,
      name,
      clientAddress(request, this.config.trustProxy === true),
    );
    if (!issued.ok) throw exchangeRefused(issued.error, reply);
    const { credential, secret } = issued.value;
    return {
      id: credential.id,
      name: credential.name,
      token: secret,
      createdAt: credential.createdAt,
    };
  }

  /** The tokens, without their values. */
  @Get()
  list(): TokenList {
    return { tokens: [...this.auth.tokens()] };
  }

  /** Revokes a token. */
  @Delete(':tokenId')
  @HttpCode(204)
  async revoke(@Param('tokenId') tokenId: string): Promise<void> {
    if (!(await this.auth.end(tokenId, 'token')))
      throw refuse(404, 'unknown-token', 'there is no such token');
  }
}
