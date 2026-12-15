import type { z } from 'zod';

import { badRequest } from './api-error.js';

/** A request's body or query checked against its contract schema; 400 `bad-request` with the issues otherwise. */
export const parseOr400 = <S extends z.ZodType>(
  schema: S,
  value: unknown,
): z.infer<S> => {
  const parsed = schema.safeParse(value ?? {});
  if (parsed.success) return parsed.data;
  throw badRequest(
    parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(body)'}: ${issue.message}`)
      .join('; '),
  );
};
