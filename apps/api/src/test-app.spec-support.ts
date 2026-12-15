import 'reflect-metadata';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';

import { textOf, type BundleFiles } from '@changebook/format';
import { packBundle } from '@changebook/format/archive';
import { apiPaths, type ApiEvent } from '@changebook/format/contract';
import {
  loadExample,
  withBundleJson,
  type ExampleName,
} from '@changebook/format/testing';

import { createApp } from './app/create-app.js';
import { serverLimits, type ServerConfig } from './lib/env.js';
import { recordEvents } from './lib/event-sink.js';
import type { AuthTuning } from './app/auth/auth.config.js';

/** The passphrase of every test backend. */
export const TEST_PASSPHRASE = 'a test passphrase of some length';

/** Who a request is sent as. */
export type TestCaller = 'owner' | 'agent' | 'none';

/** An answer of the backend: its JSON body (`null` without one) and its raw bytes. */
export interface Answer {
  readonly status: number;
  readonly headers: Readonly<
    Record<string, string | string[] | number | undefined>
  >;
  // The specs check the answers field by field; `any` keeps those checks short.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
  readonly raw: Buffer;
}

/** A request's options. */
export interface RequestOptions {
  /** A JSON body, or the raw bytes of one (then give its `content-type` in `headers`). */
  readonly body?: unknown;
  /** Sent as the owner's session, an agent's token, or without a credential; the agent by default. */
  readonly as?: TestCaller;
  readonly headers?: Readonly<Record<string, string>>;
}

/** A backend on a temp data folder, for injected requests. */
export interface TestApp {
  readonly app: NestFastifyApplication;
  readonly config: ServerConfig;
  readonly dataDir: string;
  /** Every event the backend announced, in order. */
  readonly events: readonly ApiEvent[];
  /** The headers that make a request the owner's (session cookie, CSRF header, origin) or an agent's (bearer token). */
  readonly credentials: Readonly<
    Record<TestCaller, Readonly<Record<string, string>>>
  >;
  readonly request: (
    method: string,
    url: string,
    options?: RequestOptions,
  ) => Promise<Answer>;
  /** Publishes a bundle (packed here) under its own id, or the id given. */
  readonly publish: (
    files: BundleFiles,
    options?: { readonly id?: string; readonly as?: TestCaller },
  ) => Promise<Answer>;
  /** Closes this backend and opens a new one on the same data folder (a restart). */
  readonly restart: () => Promise<TestApp>;
}

/** How a spec's backend differs from the default one. */
export interface TestAppOptions {
  /** A data folder the spec prepared; a fresh temp folder when not given. */
  readonly dataDir?: string;
  readonly config?: Partial<Omit<ServerConfig, 'dataDir'>>;
  /** The auth part's clock (wrong passphrases answer at once in specs). */
  readonly auth?: AuthTuning;
}

/** The host the specs' requests name, and the origin of the owner's requests (the CSRF rule). */
export const TEST_HOST = 'changebook.test';
export const TEST_ORIGIN = `http://${TEST_HOST}`;
/** The name of the agent's token. */
export const TEST_AGENT = 'claude@box';

/** The `Cookie` header of a `Set-Cookie` answer. */
export const cookieOf = (answer: Answer): string =>
  String(answer.headers['set-cookie'] ?? '').split(';')[0] ?? '';

/** The headers of a request as the web sends it with a session cookie. */
export const ownerHeaders = (cookie: string): Record<string, string> => ({
  cookie,
  'x-changebook': '1',
  origin: TEST_ORIGIN,
});

/** The example bundle as version `n` of `hello-name` (version 1 as it is; later ones with a version note). */
export const exampleVersion = (
  n: number,
  change: (json: Record<string, unknown>) => Record<string, unknown> = (j) => j,
  example: ExampleName = 'hello-bundle',
): BundleFiles =>
  withBundleJson(loadExample(example), (json) =>
    change({
      ...json,
      version: n,
      ...(n >= 2 ? { versionNote: `Version ${n}.` } : {}),
      addresses: undefined,
    }),
  );

/** The id in a bundle's `bundle.json`. */
const idOf = (files: BundleFiles): string =>
  (
    JSON.parse(textOf(files.get('bundle.json') ?? new Uint8Array())) as {
      readonly id: string;
    }
  ).id;

/**
 * Opens backends for the spec file that calls it at its top, and closes them and removes their data folders after
 * each test.
 */
export const testApp = () => {
  const open: NestFastifyApplication[] = [];
  const folders: string[] = [];

  afterEach(async () => {
    for (const app of open.splice(0)) await app.close();
    for (const dir of folders.splice(0))
      await rm(dir, { recursive: true, force: true });
  });

  const start = async (options: TestAppOptions = {}): Promise<TestApp> => {
    let dataDir = options.dataDir;
    if (dataDir === undefined) {
      dataDir = await mkdtemp(join(tmpdir(), 'changebook-api-'));
      folders.push(dataDir);
    }
    const config: ServerConfig = {
      listen: { host: '127.0.0.1', port: 0 },
      passphrase: TEST_PASSPHRASE,
      trustProxy: false,
      limits: serverLimits(),
      ...options.config,
      dataDir,
    };
    const events: ApiEvent[] = [];
    const app = await createApp({
      config,
      events: recordEvents(events),
      auth: { wrongPassphraseDelayMs: 0, ...options.auth },
      logs: false,
    });
    open.push(app);
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    const credentials: Record<TestCaller, Record<string, string>> = {
      owner: {},
      agent: {},
      none: {},
    };

    const request = async (
      method: string,
      url: string,
      { body, as = 'agent', headers = {} }: RequestOptions = {},
    ): Promise<Answer> => {
      const raw = body instanceof Uint8Array;
      const answer = await app.inject({
        method: method as 'GET',
        url,
        headers: {
          host: TEST_HOST,
          ...(body !== undefined && !raw
            ? { 'content-type': 'application/json' }
            : {}),
          ...credentials[as],
          ...headers,
        },
        ...(body === undefined
          ? {}
          : { payload: raw ? Buffer.from(body) : JSON.stringify(body) }),
      });
      const bytes = answer.rawPayload;
      let json: unknown = null;
      if (
        String(answer.headers['content-type'] ?? '').startsWith(
          'application/json',
        )
      )
        json = JSON.parse(bytes.toString('utf8')) as unknown;
      return {
        status: answer.statusCode,
        headers: answer.headers,
        body: json,
        raw: bytes,
      };
    };

    const session = await request('POST', '/api/session', {
      as: 'none',
      body: { passphrase: config.passphrase },
    });
    const token = await request('POST', '/api/tokens', {
      as: 'none',
      body: { passphrase: config.passphrase, name: TEST_AGENT },
    });
    // A spec that starts with another passphrase on old credentials gets none here.
    if (session.status === 204)
      credentials.owner = ownerHeaders(cookieOf(session));
    if (token.status === 201)
      credentials.agent = {
        authorization: `Bearer ${(token.body as { token: string }).token}`,
      };

    const self: TestApp = {
      app,
      config,
      dataDir,
      events,
      credentials,
      request,
      publish: (files, { id, as } = {}) => {
        const packed = packBundle(files, config.limits);
        if (!packed.ok) throw new Error(`cannot pack: ${packed.error}`);
        return request('POST', apiPaths.versions(id ?? idOf(files)), {
          body: packed.value,
          ...(as === undefined ? {} : { as }),
          headers: { 'content-type': 'application/gzip' },
        });
      },
      restart: async () => {
        await app.close();
        open.splice(open.indexOf(app), 1);
        return start({ ...options, dataDir });
      },
    };
    return self;
  };

  return { start };
};
