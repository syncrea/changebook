import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { addressSchema, COMMENT_ID } from '@changebook/format';
import { apiPaths, threadSchema } from '@changebook/format/contract';

import {
  readBundleRecord,
  writeBundleRecord,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import { createClient } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';

/** Checks a thread id's shape; exit 2 otherwise. */
export const checkThreadId = (id: string): string =>
  COMMENT_ID.test(id)
    ? id
    : fail(
        EXIT.usage,
        `${JSON.stringify(id)} is no thread id (like c_7k2qm4xd9a)`,
      );

/** The text of a reply: the argument, else `--reply-file`; exit 2 when there is none or both. */
export const replyText = async (
  ctx: Context,
  text: string | undefined,
  file: string | undefined,
): Promise<string> => {
  if (text !== undefined && file !== undefined)
    fail(EXIT.usage, 'give the reply or --reply-file, not both');
  const body =
    file === undefined
      ? text
      : (await readFile(resolve(ctx.cwd, file), 'utf8')).trim();
  return body === undefined || body === ''
    ? fail(EXIT.usage, 'the reply is missing')
    : body;
};

/** The addresses of a record with one answer added or replaced. */
export const withAddress = (
  addresses: unknown,
  comment: string,
  reply: string,
): readonly unknown[] => [
  ...(Array.isArray(addresses) ? addresses : []).filter(
    (address: unknown) =>
      !(
        typeof address === 'object' &&
        address !== null &&
        (address as { comment?: unknown }).comment === comment
      ),
  ),
  { comment, reply },
];

/** `changebook address <thread> <reply>` (D10): records an answer that goes out with the next publish. */
export const address = async (
  ctx: Context,
  folder: BundleFolder,
  thread: string,
  reply: string,
): Promise<void> => {
  const parsed = addressSchema.safeParse({
    comment: checkThreadId(thread),
    reply,
  });
  if (!parsed.success)
    return fail(EXIT.usage, `the reply is too long or empty`);
  const record = await readBundleRecord(folder.dir);
  const addresses = withAddress(
    record['addresses'],
    parsed.data.comment,
    parsed.data.reply,
  );
  await writeBundleRecord(folder.dir, { ...record, addresses });
  ctx.out(
    `${thread}: answered with the next publish (${addresses.length} answers waiting)`,
  );
};

/** What `reply`, `resolve` and `reopen` do on the server at once. */
export type ThreadAction = 'reply' | 'resolve' | 'reopen';

/** `changebook reply|resolve|reopen <thread>` (D10). */
export const actOnThread = async (
  ctx: Context,
  id: string,
  action: ThreadAction,
  thread: string,
  text: string | undefined,
  server?: string,
): Promise<void> => {
  checkThreadId(thread);
  const client = await createClient(ctx, server);
  const answer =
    action === 'reply'
      ? await client.call('POST', apiPaths.replies(id, thread), {
          body: { body: text },
          schema: threadSchema,
        })
      : await client.call(
          'POST',
          action === 'resolve'
            ? apiPaths.resolve(id, thread)
            : apiPaths.reopen(id, thread),
          {
            body: text === undefined ? {} : { reply: text },
            schema: threadSchema,
          },
        );
  ctx.out(
    `${thread}: ${answer.data?.state ?? 'done'}${action === 'reply' ? ', replied' : ''}`,
  );
};
