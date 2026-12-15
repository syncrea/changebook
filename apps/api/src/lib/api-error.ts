import { HttpException } from '@nestjs/common';

import type { ApiError, ApiErrorCode } from '@changebook/format/contract';

/** A refusal in the contract's shape `{ code, message, details? }` (add-api D3). */
export const apiError = (
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown,
): HttpException =>
  new HttpException(
    {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    } satisfies ApiError,
    status,
  );

/** 404 `not-found`. */
export const notFound = (message = 'not found'): HttpException =>
  apiError(404, 'not-found', message);

/** 400 `bad-request` for a body or query outside its schema. */
export const badRequest = (message: string, details?: unknown): HttpException =>
  apiError(400, 'bad-request', message, details);
