import {
  apiPaths,
  tokenListSchema,
  type TokenInfo,
} from '@changebook/format/contract';

import { createClient, createToken, type Client } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { resolveTarget, type ServerTarget } from '../lib/credentials.js';
import { isLoopback, readLocalPassphrase } from '../lib/local-server.js';
import { promptHidden } from '../lib/prompt.js';

/** Options of `changebook token --name <agent>`. */
export interface TokenOptions {
  readonly name?: string;
  readonly server?: string;
  readonly json?: boolean;
}

/** The passphrase to make a token with: `CHANGEBOOK_PASSPHRASE`, the local server's file, else asked (hidden). */
const passphraseFor = async (
  ctx: Context,
  target: ServerTarget,
): Promise<string> => {
  const fromEnv = ctx.env['CHANGEBOOK_PASSPHRASE'];
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  const local =
    target.localData === undefined
      ? undefined
      : await readLocalPassphrase(target.localData);
  if (local !== undefined) return local;
  const answer = await promptHidden(
    `Passphrase for ${target.server}: `,
    ctx.stdin,
    ctx.stderr,
  );
  if (!answer.ok || answer.value === '')
    return fail(
      EXIT.usage,
      `no passphrase (${answer.ok ? 'empty' : answer.error})`,
    );
  return answer.value;
};

/** Whether a server's URL names this machine only (an agent elsewhere cannot reach it there). */
const loopbackUrl = (server: string): boolean =>
  isLoopback(new URL(server).hostname);

/**
 * `changebook token --name <agent>`: a named token for an agent elsewhere (a container, another machine), made with
 * the passphrase and not stored here. Prints `CHANGEBOOK_URL` and `CHANGEBOOK_TOKEN` to stdout, the token this once.
 */
export const makeToken = async (
  ctx: Context,
  options: TokenOptions,
): Promise<void> => {
  const name = options.name?.trim() ?? '';
  if (name === '')
    return fail(
      EXIT.usage,
      'name the agent the token is for: changebook token --name <agent>',
    );
  if (name.length > 120)
    return fail(EXIT.usage, 'a token’s name has at most 120 characters');
  const target = await resolveTarget(ctx, options.server);
  // The meta first: a server that is not running, or that this CLI does not speak with, is named before anything.
  await (await createClient(ctx, options.server)).meta();
  const created = await createToken(
    target.server,
    await passphraseFor(ctx, target),
    name,
  );
  if (options.json === true) {
    ctx.out(
      JSON.stringify(
        {
          server: target.server,
          id: created.id,
          name: created.name,
          token: created.token,
          createdAt: created.createdAt,
        },
        null,
        2,
      ),
    );
    return;
  }
  ctx.err(
    `token ${created.name} (${created.id}) made; give the agent these two variables (the token is shown this once):`,
  );
  ctx.out(`CHANGEBOOK_URL=${target.server}`);
  ctx.out(`CHANGEBOOK_TOKEN=${created.token}`);
  if (loopbackUrl(target.server))
    ctx.err(
      `${target.server} is reached from this machine only: for a container or another machine, use an address that reaches it (changebook serve --host)`,
    );
};

const tokensOf = async (client: Client): Promise<readonly TokenInfo[]> => {
  const answer = await client.call('GET', apiPaths.tokens, {
    schema: tokenListSchema,
  });
  return answer.data?.tokens ?? [];
};

/** `changebook token list`: the tokens of the server, with their ids and times (never their values). */
export const listTokens = async (
  ctx: Context,
  options: Omit<TokenOptions, 'name'>,
): Promise<void> => {
  const tokens = await tokensOf(await createClient(ctx, options.server));
  if (options.json === true) {
    ctx.out(JSON.stringify({ tokens }, null, 2));
    return;
  }
  if (tokens.length === 0) {
    ctx.out('no tokens');
    return;
  }
  for (const token of tokens)
    ctx.out(
      `${token.name}  ${token.id}  made ${token.createdAt}  last used ${token.lastUsedAt ?? '-'}`,
    );
};

/** `changebook token revoke <name-or-id>`: revokes one token, by its id or by a name only one token has. */
export const revokeToken = async (
  ctx: Context,
  which: string,
  options: Omit<TokenOptions, 'name'>,
): Promise<void> => {
  const client = await createClient(ctx, options.server);
  const tokens = await tokensOf(client);
  const byId = tokens.find((t) => t.id === which);
  const byName = tokens.filter((t) => t.name === which);
  if (byId === undefined && byName.length > 1)
    return fail(
      EXIT.usage,
      `${byName.length} tokens are named ${which}: revoke one by its id (${byName.map((t) => t.id).join(', ')})`,
    );
  const token = byId ?? byName[0];
  if (token === undefined)
    return fail(
      EXIT.refused,
      `${client.server} has no token ${which} (changebook token list names them)`,
    );
  const answer = await client.call('DELETE', apiPaths.token(token.id), {
    allow: [404],
  });
  // 404: revoked in the meantime; it is gone either way.
  if (options.json === true) {
    ctx.out(
      JSON.stringify({ revoked: { id: token.id, name: token.name } }, null, 2),
    );
    return;
  }
  ctx.out(
    `revoked token ${token.name} (${token.id}) on ${client.server}${answer.status === 404 ? ' (it was gone already)' : ''}`,
  );
};
