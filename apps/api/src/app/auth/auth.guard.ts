import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';

import { apiError as refuse } from '../../lib/api-error.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';
import { AuthService } from './auth.service.js';
import { PUBLIC_ROUTE } from './authenticated.js';
import { setCaller } from './caller.js';
import {
  bearerToken,
  cameOverHttps,
  csrfAllowed,
  readCookie,
  sessionCookieName,
} from './http.js';

const unauthenticated = () =>
  refuse(401, 'unauthenticated', 'a session or a token is needed');

/**
 * The one guard of every route (global): routes marked {@link Public} pass; every other needs a bearer token or
 * the session cookie, and a cookie request other than GET or HEAD must pass the CSRF rule (add-api D5).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return false;
    const open = this.reflector.getAllAndOverride<boolean | undefined>(
      PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );
    if (open === true) return true;
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const bearer = bearerToken(request.headers.authorization);
    if (bearer === null) throw unauthenticated();
    if (bearer !== undefined) {
      const caller = this.auth.authenticate(bearer, 'token');
      if (caller === undefined) throw unauthenticated();
      setCaller(request, caller);
      return true;
    }
    const https = cameOverHttps(request, this.config.trustProxy === true);
    const cookie = readCookie(request.headers.cookie, sessionCookieName(https));
    const caller =
      cookie === undefined
        ? undefined
        : this.auth.authenticate(cookie, 'session');
    if (caller === undefined) throw unauthenticated();
    if (!csrfAllowed(request.method, request.headers))
      throw refuse(
        403,
        'csrf',
        'a request with the session cookie needs X-Changebook: 1 and this server as its Origin',
      );
    setCaller(request, caller);
    return true;
  }
}
