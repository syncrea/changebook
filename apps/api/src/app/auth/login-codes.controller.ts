import { Controller, HttpCode, Inject, Post } from '@nestjs/common';

import type { LoginCode } from '@changebook/format/contract';

import { apiError as refuse } from '../../lib/api-error.js';
import { AuthService } from './auth.service.js';
import { CurrentCaller, type Caller } from './caller.js';

/**
 * `/api/login-codes`: a CLI asks for a one-time code that logs a browser in (`changebook open`,
 * add-agent-portability D3). Only a token may ask; a web session is refused like no credential.
 */
@Controller('login-codes')
export class LoginCodesController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  /** A new code, valid for a minute and for one login. */
  @Post()
  @HttpCode(201)
  create(@CurrentCaller() caller: Caller): LoginCode {
    if (caller.kind !== 'token')
      throw refuse(
        401,
        'unauthenticated',
        'only a token may ask for a login code',
      );
    return this.auth.issueLoginCode();
  }
}
