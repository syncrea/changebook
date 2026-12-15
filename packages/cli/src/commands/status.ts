import {
  apiPaths,
  bundleDetailSchema,
  statusBodySchema,
} from '@changebook/format/contract';

import { createClient } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';

const STATUSES = statusBodySchema.shape.status.options;

/** `changebook status <draft|in-review|merged|closed>` (D10): sets the change's status on the server. */
export const setStatus = async (
  ctx: Context,
  id: string,
  status: string,
  server?: string,
): Promise<void> => {
  const body = statusBodySchema.safeParse({ status });
  if (!body.success)
    return fail(EXIT.usage, `${status} is not one of ${STATUSES.join(', ')}`);
  const client = await createClient(ctx, server);
  const answer = await client.call('PATCH', apiPaths.bundle(id), {
    body: body.data,
    schema: bundleDetailSchema,
  });
  ctx.out(`${id}: ${answer.data?.status ?? status}`);
};
