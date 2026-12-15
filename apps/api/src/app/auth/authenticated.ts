import {
  createParamDecorator,
  SetMetadata,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import type { Author } from '@changebook/format/contract';

import { callerOf } from './caller.js';

/** The metadata key the guard reads: `true` on a route anyone may call. */
export const PUBLIC_ROUTE = 'changebook:public';

/**
 * Marks a controller or a route as open without a credential (health, login, token exchange). Everything else
 * under `/api` needs a session or a token (add-api D3, D5).
 */
export const Public = (): ClassDecorator & MethodDecorator =>
  SetMetadata(PUBLIC_ROUTE, true);

/**
 * Marks a controller or a route as needing a session or a token. Every route needs one already (the guard is
 * global); this states it, and overrides a {@link Public} on the controller for one route.
 */
export const Authenticated = (): ClassDecorator & MethodDecorator =>
  SetMetadata(PUBLIC_ROUTE, false);

/**
 * The author of the request's credential: the person "Owner" for a session, the token's name as an agent (D5).
 * A 401 when the guard admitted no credential (a public route), so it fails closed.
 */
export const CurrentAuthor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Author =>
    callerOf(context.switchToHttp().getRequest<FastifyRequest>()).author,
);
