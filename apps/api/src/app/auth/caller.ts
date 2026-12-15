import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import type { Author } from '@changebook/format/contract';

import { apiError as refuse } from '../../lib/api-error.js';

/** The name of every session's author (the web asks no name; add-api D5). */
export const OWNER = 'Owner';

/** Who made a request: a web session (the person "Owner") or an agent's token (its name). */
export interface Caller {
  /** The id of the credential (session or token) in `auth.json`; drafts belong to it. */
  readonly credentialId: string;
  readonly kind: 'session' | 'token';
  readonly name: string;
  /** The author of what the caller writes. */
  readonly author: Author;
}

const callers = new WeakMap<object, Caller>();

/** Records the caller of a request (the guard does, once the credential checks out). */
export const setCaller = (request: FastifyRequest, caller: Caller): void => {
  callers.set(request, caller);
};

/** The caller of a request; a 401 when the guard did not admit one (fails closed on a public route). */
export const callerOf = (request: FastifyRequest): Caller => {
  const caller = callers.get(request);
  if (caller === undefined)
    throw refuse(401, 'unauthenticated', 'a session or a token is needed');
  return caller;
};

/** The route parameter of the request's {@link Caller}. */
export const CurrentCaller = createParamDecorator(
  (_: unknown, context: ExecutionContext): Caller =>
    callerOf(context.switchToHttp().getRequest<FastifyRequest>()),
);
