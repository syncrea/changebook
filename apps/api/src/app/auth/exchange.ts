import type { HttpException } from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import { apiError as refuse } from '../../lib/api-error.js';
import type { ExchangeRefusal } from './auth.service.js';

/** The answer to a refused passphrase exchange: 401, or 429 with `Retry-After`. */
export const exchangeRefused = (
  refusal: ExchangeRefusal,
  reply: FastifyReply,
): HttpException => {
  if (refusal.code === 'wrong-passphrase')
    return refuse(401, 'wrong-passphrase', 'the passphrase is not right');
  void reply.header('retry-after', String(refusal.retryAfter));
  return refuse(
    429,
    'rate-limited',
    `too many wrong passphrases; try again in ${refusal.retryAfter} s`,
    { retryAfter: refusal.retryAfter },
  );
};
