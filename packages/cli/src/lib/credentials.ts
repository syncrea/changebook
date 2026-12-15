import { readFile } from 'node:fs/promises';
import { hostname, homedir, userInfo } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { writeAtomic } from './bundle-folder.js';
import { EXIT, fail, type Context } from './context.js';
import { localDataDir, localServerUrl } from './local-server.js';

/** A token the CLI holds for one server (add-cli D8). */
export const credentialSchema = z.strictObject({
  server: z.string().min(1),
  token: z.string().min(1),
  name: z.string().min(1),
  /** The token's id on the server (as `GET /api/tokens` lists it). */
  id: z.string().min(1).optional(),
});
export type Credential = z.infer<typeof credentialSchema>;

const fileSchema = z.object({ servers: z.array(credentialSchema) });

/** `$XDG_CONFIG_HOME/changebook/credentials.json` (default `~/.config/…`). */
export const credentialsFile = (ctx: Pick<Context, 'env'>): string =>
  join(
    ctx.env['XDG_CONFIG_HOME'] ?? join(ctx.env['HOME'] ?? homedir(), '.config'),
    'changebook',
    'credentials.json',
  );

/** The stored tokens, one per server; none when there is no file. */
export const readCredentials = async (
  ctx: Pick<Context, 'env'>,
): Promise<readonly Credential[]> => {
  const file = credentialsFile(ctx);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  try {
    const parsed = fileSchema.safeParse(JSON.parse(text));
    if (parsed.success) return parsed.data.servers;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return fail(
    EXIT.usage,
    `${file} is not a credentials file: remove it and log in again`,
  );
};

/** Writes the stored tokens with mode 0600. */
const writeCredentials = (
  ctx: Pick<Context, 'env'>,
  servers: readonly Credential[],
): Promise<void> =>
  writeAtomic(
    credentialsFile(ctx),
    `${JSON.stringify({ servers }, null, 2)}\n`,
    0o600,
  );

/** Stores a server's token, replacing an earlier one. */
export const storeCredential = async (
  ctx: Pick<Context, 'env'>,
  credential: Credential,
): Promise<void> => {
  const others = (await readCredentials(ctx)).filter(
    (c) => c.server !== credential.server,
  );
  await writeCredentials(ctx, [...others, credential]);
};

/** Removes a server's token. */
export const removeCredential = async (
  ctx: Pick<Context, 'env'>,
  server: string,
): Promise<void> => {
  await writeCredentials(
    ctx,
    (await readCredentials(ctx)).filter((c) => c.server !== server),
  );
};

/** The name a token gets by default: `<user>@<host>`. */
export const defaultTokenName = (): string =>
  `${userInfo().username}@${hostname()}`;

/** A server URL without a trailing slash; exit 2 when it is no http(s) URL. */
export const normalizeServer = (raw: string): string => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail(EXIT.usage, `${raw} is not a URL`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    fail(EXIT.usage, `${raw} is not an http(s) URL`);
  return url.href.replace(/\/+$/, '');
};

/** The server a command talks to. */
export interface ServerTarget {
  readonly server: string;
  /** The local server's data folder, when no server was named: its passphrase file stands in for the variable. */
  readonly localData?: string;
}

/**
 * The server (add-agent-portability D4): `--server`, else `CHANGEBOOK_URL`, else the local server of
 * `changebook serve` (the address it recorded, or `http://127.0.0.1:4380`).
 */
export const resolveTarget = async (
  ctx: Pick<Context, 'env'>,
  flag?: string,
): Promise<ServerTarget> => {
  const named = flag ?? ctx.env['CHANGEBOOK_URL'];
  if (named !== undefined && named !== '')
    return { server: normalizeServer(named) };
  const localData = localDataDir(ctx);
  return { server: await localServerUrl(localData), localData };
};

/** The server's URL of {@link resolveTarget}. */
export const resolveServer = async (
  ctx: Pick<Context, 'env'>,
  flag?: string,
): Promise<string> => (await resolveTarget(ctx, flag)).server;
