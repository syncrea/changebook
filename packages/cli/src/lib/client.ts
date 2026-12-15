import {
  API_VERSION,
  apiErrorSchema,
  apiPaths,
  CLI_HEADER,
  createdTokenSchema,
  FORMAT,
  metaAnswerSchema,
  type CreatedToken,
  type MetaAnswer,
} from '@changebook/format';
import type { z } from 'zod';

import pkg from '../../package.json' with { type: 'json' };
import { CliFailure, EXIT, fail, type Context } from './context.js';
import {
  defaultTokenName,
  readCredentials,
  resolveTarget,
  storeCredential,
  type Credential,
} from './credentials.js';
import { passphraseFile, readLocalPassphrase } from './local-server.js';

/** The CLI's version, sent with every call. */
export const CLI_VERSION: string = pkg.version;

/** A refusal of the server: its status and its `{ code, message, details }`. */
export class ServerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(`${code}: ${message}`);
    this.name = 'ServerError';
  }
}

/** The server could not be reached (a network failure, or no answer in time): worth trying again later. */
export class Unreachable extends CliFailure {
  constructor(server: string, cause: string) {
    super(EXIT.server, `cannot reach ${server}: ${cause}`);
    this.name = 'Unreachable';
  }
}

/** What a command says when nothing answers at the local server's address (D4). */
export const noLocalServer = (server: string): string =>
  `no changebook server at ${server} — start one with changebook serve`;

/** One call to the API. */
export interface CallOptions<T> {
  readonly body?: unknown;
  /** A raw body (the archive) with its content type. */
  readonly raw?: { readonly bytes: Uint8Array; readonly type: string };
  readonly query?: Readonly<Record<string, string | number | undefined>>;
  /** The schema of the answer's JSON body. */
  readonly schema?: z.ZodType<T>;
  /** Statuses answered without an error (404 for a new bundle, 204 at the end of a wait). */
  readonly allow?: readonly number[];
  /** Gives up on an answer after this many milliseconds ({@link Unreachable}); a long poll sets it. */
  readonly timeoutMs?: number;
}

/** An answer of the API. */
export interface Answer<T> {
  readonly status: number;
  /** The checked JSON body, when there is a schema and a 2xx answer with content. */
  readonly data?: T;
  /** The raw body, when there is no schema. */
  readonly bytes?: Uint8Array;
}

/** A client of one server, with its credentials (add-cli D1, D8). */
export interface Client {
  readonly server: string;
  /** The server's meta, read once per run and checked against this CLI. */
  readonly meta: () => Promise<MetaAnswer>;
  readonly call: <T>(
    method: string,
    path: string,
    options?: CallOptions<T>,
  ) => Promise<Answer<T>>;
  /** The credential in use (after the first call). */
  readonly credential: () => Credential | undefined;
}

type TokenSource = 'env' | 'stored' | 'new';

const urlOf = (
  server: string,
  path: string,
  query: CallOptions<unknown>['query'],
): string => {
  const url = new URL(server + path);
  for (const [key, value] of Object.entries(query ?? {}))
    if (value !== undefined) url.searchParams.set(key, String(value));
  return url.href;
};

const send = async (
  server: string,
  method: string,
  path: string,
  init: {
    headers: Record<string, string>;
    body?: string | Uint8Array<ArrayBuffer>;
    query?: CallOptions<unknown>['query'];
    signal?: AbortSignal;
  },
): Promise<Response> => {
  try {
    return await fetch(urlOf(server, path, init.query), {
      method,
      headers: { [CLI_HEADER]: CLI_VERSION, ...init.headers },
      ...(init.body === undefined ? {} : { body: init.body }),
      ...(init.signal === undefined ? {} : { signal: init.signal }),
    });
  } catch (error) {
    const cause =
      error instanceof Error && error.cause instanceof Error
        ? error.cause.message
        : String(error);
    throw new Unreachable(server, cause);
  }
};

/** The server's refusal as a {@link ServerError}. */
const refusal = async (response: Response): Promise<ServerError> => {
  const text = await response.text();
  try {
    const parsed = apiErrorSchema.safeParse(JSON.parse(text));
    if (parsed.success)
      return new ServerError(
        response.status,
        parsed.data.code,
        parsed.data.message,
        parsed.data.details,
      );
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  return new ServerError(
    response.status,
    `http-${response.status}`,
    response.statusText || 'refused',
  );
};

/**
 * Exchanges the passphrase for a named token (`POST /api/tokens`) without storing it: `changebook token` hands it
 * to an agent elsewhere.
 */
export const createToken = async (
  server: string,
  passphrase: string,
  name: string,
): Promise<CreatedToken> => {
  const response = await send(server, 'POST', apiPaths.tokens, {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase, name }),
  });
  if (response.status === 401)
    return fail(EXIT.server, `the passphrase was wrong for ${server}`);
  if (response.status === 429)
    return fail(
      EXIT.server,
      `${server} refuses passphrases for a while (too many wrong ones): try again later`,
    );
  if (response.status !== 201) throw await refusal(response);
  const created = createdTokenSchema.safeParse(await response.json());
  if (!created.success)
    return fail(EXIT.refused, `${server} answered an unexpected token`);
  return created.data;
};

/** Exchanges the passphrase for a named token (`POST /api/tokens`) and stores it. */
const exchange = async (
  ctx: Context,
  server: string,
  passphrase: string,
  name: string,
): Promise<Credential> => {
  const created = await createToken(server, passphrase, name);
  const credential = {
    server,
    token: created.token,
    name: created.name,
    id: created.id,
  };
  await storeCredential(ctx, credential);
  return credential;
};

/** Gets a token for a server with the passphrase given, and stores it (`login`, and the environment). */
export const logIn = (
  ctx: Context,
  server: string,
  passphrase: string,
  name = defaultTokenName(),
): Promise<Credential> => exchange(ctx, server, passphrase, name);

const versionProblem = (meta: MetaAnswer): string | undefined => {
  if (meta.apiVersion !== API_VERSION)
    return `the server speaks API version ${meta.apiVersion}, this CLI version ${API_VERSION}: update the plugin: changebook self-update`;
  if (meta.formats.includes(FORMAT)) return undefined;
  // A server that reads only older formats is behind this CLI (add-plan-phase D1); one that dropped ours is ahead.
  return meta.formats.every((format) => format < FORMAT)
    ? `the server reads bundle formats ${meta.formats.join(', ')}, this CLI writes ${FORMAT}: update the server`
    : `the server does not read bundle format ${FORMAT} (it reads ${meta.formats.join(', ')}): update the plugin: changebook self-update`;
};

interface Held {
  readonly credential: Credential;
  readonly source: TokenSource;
}

/** The state of one client in one run. */
interface Session {
  readonly ctx: Context;
  readonly server: string;
  /** The local server's data folder, when no server was named (D4). */
  readonly localData?: string;
  held?: Held;
  meta?: MetaAnswer;
}

/** The passphrase to exchange: `CHANGEBOOK_PASSPHRASE`, else for the local server its passphrase file (D4). */
const passphraseOf = async (session: Session): Promise<string | undefined> => {
  const value = session.ctx.env['CHANGEBOOK_PASSPHRASE'];
  if (value !== undefined && value !== '') return value;
  return session.localData === undefined
    ? undefined
    : readLocalPassphrase(session.localData);
};

/** What to do without any passphrase. */
const noCredentials = (session: Session): string =>
  session.localData === undefined
    ? `no credentials for ${session.server}: set CHANGEBOOK_PASSPHRASE or run \`changebook login\``
    : `no credentials for ${session.server}: cannot read ${passphraseFile(session.localData)} (run changebook as the user of changebook serve, or set CHANGEBOOK_PASSPHRASE)`;

/** The credential to use: `CHANGEBOOK_TOKEN`, else the stored token, else one for `CHANGEBOOK_PASSPHRASE`. */
const credentialOf = async (session: Session): Promise<Held> => {
  if (session.held !== undefined) return session.held;
  const { ctx, server } = session;
  const fromEnv = ctx.env['CHANGEBOOK_TOKEN'];
  if (fromEnv !== undefined && fromEnv !== '')
    return (session.held = {
      credential: { server, token: fromEnv, name: 'CHANGEBOOK_TOKEN' },
      source: 'env',
    });
  const stored = (await readCredentials(ctx)).find((c) => c.server === server);
  if (stored !== undefined)
    return (session.held = { credential: stored, source: 'stored' });
  const secret = await passphraseOf(session);
  if (secret === undefined) return fail(EXIT.server, noCredentials(session));
  return (session.held = {
    credential: await exchange(ctx, server, secret, defaultTokenName()),
    source: 'new',
  });
};

type SendInit = Parameters<typeof send>[3];

/** Sends with the bearer token; a refused stored token is replaced once with the passphrase (D8). */
const authorized = async (
  session: Session,
  method: string,
  path: string,
  init: Omit<SendInit, 'headers'> & { headers?: Record<string, string> },
): Promise<Response> => {
  const { credential, source } = await credentialOf(session);
  const { ctx, server } = session;
  const go = (token: string): Promise<Response> =>
    send(server, method, path, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${token}` },
    });
  const response = await go(credential.token);
  if (response.status !== 401) return response;
  await response.body?.cancel();
  const secret = await passphraseOf(session);
  if (source === 'stored' && secret !== undefined) {
    session.held = {
      credential: await exchange(ctx, server, secret, credential.name),
      source: 'new',
    };
    const again = await go(session.held.credential.token);
    if (again.status !== 401) return again;
  }
  return fail(
    EXIT.server,
    source === 'env'
      ? `${server} refused CHANGEBOOK_TOKEN (revoked, or the server's passphrase changed): ask the owner for a new one`
      : `${server} refused the stored token: set CHANGEBOOK_PASSPHRASE or run \`changebook login\``,
  );
};

/**
 * Reads `GET /api/meta` once and refuses a server this CLI does not speak with (D1). The route is public, so the
 * check comes before any credential is used or made.
 */
const readMeta = async (session: Session): Promise<MetaAnswer> => {
  if (session.meta !== undefined) return session.meta;
  const response = await send(session.server, 'GET', apiPaths.meta, {
    headers: {},
  }).catch((error: unknown) => {
    if (error instanceof Unreachable && session.localData !== undefined)
      return fail(EXIT.refused, noLocalServer(session.server));
    throw error;
  });
  if (!response.ok) throw await refusal(response);
  const parsed = metaAnswerSchema.safeParse(await response.json());
  if (!parsed.success)
    return fail(
      EXIT.refused,
      `${session.server} is no changebook server this CLI understands: update the plugin: changebook self-update`,
    );
  const problem = versionProblem(parsed.data);
  if (problem !== undefined) fail(EXIT.refused, problem);
  return (session.meta = parsed.data);
};

const bodyOf = (
  options: CallOptions<unknown>,
): {
  headers: Record<string, string>;
  body?: string | Uint8Array<ArrayBuffer>;
} => {
  if (options.raw !== undefined)
    return {
      headers: { 'content-type': options.raw.type },
      body: options.raw.bytes as Uint8Array<ArrayBuffer>,
    };
  if (options.body !== undefined)
    return {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(options.body),
    };
  return { headers: {} };
};

const call = async <T>(
  session: Session,
  method: string,
  path: string,
  options: CallOptions<T> = {},
): Promise<Answer<T>> => {
  await readMeta(session);
  const signal =
    options.timeoutMs === undefined
      ? undefined
      : AbortSignal.timeout(options.timeoutMs);
  const response = await authorized(session, method, path, {
    ...bodyOf(options),
    query: options.query,
    ...(signal === undefined ? {} : { signal }),
  });
  const allowed = options.allow?.includes(response.status) === true;
  if (!response.ok && !allowed) throw await refusal(response);
  if (!response.ok || response.status === 204) {
    await response.body?.cancel();
    return { status: response.status };
  }
  if (options.schema === undefined)
    return {
      status: response.status,
      bytes: new Uint8Array(await response.arrayBuffer()),
    };
  const parsed = options.schema.safeParse(await response.json());
  if (!parsed.success)
    return fail(
      EXIT.refused,
      `${session.server} answered ${method} ${path} with an unexpected body: ${parsed.error.issues[0]?.message ?? ''}`,
    );
  return { status: response.status, data: parsed.data };
};

/** A client of the server named by `--server` or `CHANGEBOOK_URL`, else of the local server (D4). */
export const createClient = async (
  ctx: Context,
  serverFlag?: string,
): Promise<Client> => {
  const target = await resolveTarget(ctx, serverFlag);
  const session: Session = { ctx, ...target };
  return {
    server: session.server,
    meta: () => readMeta(session),
    call: (method, path, options) => call(session, method, path, options),
    credential: () => session.held?.credential,
  };
};
