import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import { messageOf } from '@changebook/format';
import type { ApiError, ApiErrorCode } from '@changebook/format/contract';

const CODES: Readonly<Record<number, ApiErrorCode>> = {
  400: 'bad-request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
  405: 'method-not-allowed',
  413: 'too-large',
  415: 'unsupported-media-type',
  429: 'rate-limited',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** The contract's error body of an HTTP error: its own when it has a `code`, one made from its status otherwise. */
export const errorBody = (status: number, response: unknown): ApiError => {
  if (isRecord(response) && typeof response['code'] === 'string')
    return {
      code: response['code'],
      message:
        typeof response['message'] === 'string' ? response['message'] : '',
      ...(response['details'] === undefined
        ? {}
        : { details: response['details'] }),
    };
  const message =
    isRecord(response) && typeof response['message'] === 'string'
      ? response['message']
      : typeof response === 'string'
        ? response
        : 'error';
  return {
    code: CODES[status] ?? (status >= 500 ? 'internal' : 'bad-request'),
    message,
  };
};

/** Answers every error as `{ code, message, details? }` (add-api D3); an unexpected one as 500 without its message. */
@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiError');

  catch(error: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>();
    if (error instanceof HttpException) {
      const status = error.getStatus();
      void reply.status(status).send(errorBody(status, error.getResponse()));
      return;
    }
    const fastifyStatus =
      isRecord(error) && typeof error['statusCode'] === 'number'
        ? error['statusCode']
        : undefined;
    if (fastifyStatus !== undefined && fastifyStatus < 500) {
      void reply
        .status(fastifyStatus)
        .send(errorBody(fastifyStatus, { message: messageOf(error) }));
      return;
    }
    this.logger.error(
      messageOf(error),
      error instanceof Error ? error.stack : undefined,
    );
    void reply
      .status(500)
      .send({ code: 'internal', message: 'internal error' } satisfies ApiError);
  }
}
