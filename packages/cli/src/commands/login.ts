import { apiPaths, CLI_HEADER } from '@changebook/format/contract';

import { CLI_VERSION, logIn } from '../lib/client.js';
import { EXIT, fail, type Context, type ExitCode } from '../lib/context.js';
import {
  defaultTokenName,
  readCredentials,
  removeCredential,
  resolveServer,
} from '../lib/credentials.js';
import { promptHidden } from '../lib/prompt.js';

/** `changebook login [--server <url>] [--name <name>]` (D8): the passphrase, asked hidden, for a stored token. */
export const login = async (
  ctx: Context,
  options: { readonly server?: string; readonly name?: string },
): Promise<void> => {
  const server = await resolveServer(ctx, options.server);
  const answer = await promptHidden(
    `Passphrase for ${server}: `,
    ctx.stdin,
    ctx.stderr,
  );
  if (!answer.ok || answer.value === '')
    return fail(
      EXIT.usage,
      `no passphrase (${answer.ok ? 'empty' : answer.error})`,
    );
  const credential = await logIn(
    ctx,
    server,
    answer.value,
    options.name ?? defaultTokenName(),
  );
  ctx.out(`logged in to ${server} as ${credential.name}`);
};

/** Why a token could not be revoked, with the exit code to say it with. */
interface NotRevoked {
  readonly exit: ExitCode;
  readonly message: string;
}

/** Revokes a token with `DELETE /api/session` as that token; `undefined` when it is gone. */
const revoke = async (
  server: string,
  token: string,
): Promise<NotRevoked | undefined> => {
  let status: number;
  try {
    const response = await fetch(`${server}${apiPaths.session}`, {
      method: 'DELETE',
      headers: { [CLI_HEADER]: CLI_VERSION, authorization: `Bearer ${token}` },
    });
    status = response.status;
    await response.body?.cancel();
  } catch {
    return { exit: EXIT.server, message: `cannot reach ${server}` };
  }
  // 401: the server no longer knows the token (revoked, or the passphrase changed); it is gone either way.
  return status === 204 || status === 401
    ? undefined
    : {
        exit: EXIT.refused,
        message: `${server} did not revoke the token (${status})`,
      };
};

/**
 * `changebook logout [--server <url>]` (D8): revokes the token in use, `CHANGEBOOK_TOKEN` or the stored one, and
 * removes a stored one.
 */
export const logout = async (
  ctx: Context,
  options: { readonly server?: string },
): Promise<void> => {
  const server = await resolveServer(ctx, options.server);
  const fromEnv = ctx.env['CHANGEBOOK_TOKEN'];
  if (fromEnv !== undefined && fromEnv !== '') {
    const problem = await revoke(server, fromEnv);
    if (problem !== undefined) return fail(problem.exit, problem.message);
    ctx.out(`revoked CHANGEBOOK_TOKEN on ${server}`);
    return;
  }
  const credential = (await readCredentials(ctx)).find(
    (c) => c.server === server,
  );
  if (credential === undefined)
    return fail(EXIT.refused, `there is no stored token for ${server}`);
  const problem = await revoke(server, credential.token);
  if (problem !== undefined)
    return fail(problem.exit, `${problem.message}: the token stays stored`);
  await removeCredential(ctx, server);
  ctx.out(`logged out of ${server}`);
};
