// A small fake of the changebook API, built from the contract's schemas: enough of add-api D3 for the CLI's specs
// that need to see the requests or stage what the real API does not (another API version, a race of two
// publishes); api-commands.spec.ts runs the scenarios against the real API. Requests are checked against the
// contract and recorded.
import { randomBytes } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  checkBundle,
  indexBundle,
  INDEX_VERSION,
  readTarget,
  FORMATS,
  LIMITS,
  passes,
  phaseOf,
  readBundleJson,
  textOf,
  type BundleFiles,
  type BundleJson,
  type Review,
  type Thread,
} from '@changebook/format';
import { readArchive } from '@changebook/format/archive';
import {
  API_VERSION,
  createTokenBodySchema,
  resolveBodySchema,
  reviewsQuerySchema,
  statusBodySchema,
  textBodySchema,
  threadsQuerySchema,
  type BundleDetail,
  type BundleStatus,
} from '@changebook/format/contract';
import type { z } from 'zod';

/** A published version as the fake keeps it. */
interface StoredVersion {
  readonly bundle: BundleJson;
  readonly files: BundleFiles;
  readonly archive: Uint8Array;
  readonly publisher: string;
  readonly publishedAt: string;
}

/** A change as the fake keeps it. */
interface StoredBundle {
  readonly versions: StoredVersion[];
  status: BundleStatus;
  /** The version an `approve` review was sent on. */
  approvedVersion?: number;
  readonly threads: Thread[];
  readonly reviews: Review[];
}

/** A request the fake got. */
export interface Recorded {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingMessage['headers'];
  readonly body: string;
}

/** The fake server and its knobs. */
export interface FakeServer {
  readonly url: string;
  readonly requests: Recorded[];
  readonly bundles: Map<string, StoredBundle>;
  /** The passphrase the server takes. */
  passphrase: string;
  apiVersion: number;
  /** The bundle formats `GET /api/meta` announces (default: every format this build reads). */
  formats: readonly number[];
  /** The index version `GET /api/meta` names (default: this build's); `undefined` for a server that names none. */
  indexVersion: number | undefined;
  /** Answers the next publish with a version conflict. */
  conflictOnce: boolean;
  /** Answers this many of the next reads of the reviews with 503, as a proxy does while the server restarts. */
  reviewOutages: number;
  /** Forgets every token (the passphrase changed). */
  readonly revokeTokens: () => void;
  readonly tokenCount: () => number;
  /** Accepts a token made elsewhere (`CHANGEBOOK_TOKEN`). */
  readonly addToken: (token: string, name: string) => void;
  /** The owner comments on a version (published at once, as with `draft: false`), or picks an option of a decision. */
  readonly comment: (
    id: string,
    input: {
      version: number;
      target: string;
      body: string;
      placement?: Thread['placement'];
      choice?: { option: string };
    },
  ) => Thread;
  /** The owner sends a review of the threads made since the last one. */
  readonly review: (
    id: string,
    input: { verdict: Review['verdict']; body?: string },
  ) => Review;
  readonly close: () => Promise<void>;
}

const AT = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
const OWNER = { name: 'Owner', kind: 'person' } as const;

const json = (res: ServerResponse, status: number, body?: unknown): void => {
  res.writeHead(
    status,
    body === undefined ? {} : { 'content-type': 'application/json' },
  );
  res.end(body === undefined ? undefined : JSON.stringify(body));
};
const refuse = (
  res: ServerResponse,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void =>
  json(res, status, {
    code,
    message,
    ...(details === undefined ? {} : { details }),
  });

const readBody = async (req: IncomingMessage): Promise<Buffer> => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

const parse = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  res: ServerResponse,
): T | undefined => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) refuse(res, 400, 'bad-request', parsed.error.message);
  return parsed.success ? parsed.data : undefined;
};

const detailOf = (id: string, stored: StoredBundle): BundleDetail => {
  const first = stored.versions[0] as StoredVersion;
  const latest = stored.versions.at(-1) as StoredVersion;
  return {
    id,
    title: latest.bundle.title,
    summary: latest.bundle.summary,
    repo: {
      name: latest.bundle.repo.name,
      ...(latest.bundle.repo.branch === undefined
        ? {}
        : { branch: latest.bundle.repo.branch }),
    },
    status: stored.status,
    latestVersion: stored.versions.length,
    author: latest.bundle.author,
    createdAt: first.publishedAt,
    updatedAt: latest.publishedAt,
    openThreads: stored.threads.filter((t) => t.state === 'open').length,
    ...(stored.approvedVersion === undefined
      ? {}
      : { approvedVersion: stored.approvedVersion }),
    phase: phaseOf(latest.bundle),
    versions: stored.versions.map((v, i) => ({
      version: i + 1,
      publishedAt: v.publishedAt,
      publisher: v.publisher,
      title: v.bundle.title,
      ...(v.bundle.versionNote === undefined
        ? {}
        : { versionNote: v.bundle.versionNote }),
      addresses: (v.bundle.addresses ?? []).map((a) => a.comment),
      base: v.bundle.base,
      head: v.bundle.head,
      files: v.bundle.files.length,
      additions: 0,
      deletions: 0,
      warnings: 0,
      phase: phaseOf(v.bundle),
    })),
    reviews: stored.reviews,
  };
};

/** Starts the fake on a free port of 127.0.0.1. */
export const startFakeServer = async (
  passphrase = 'a long test passphrase',
): Promise<FakeServer> => {
  const tokens = new Map<string, { id: string; name: string }>();
  const waiting = new Set<() => void>();
  const bundles = new Map<string, StoredBundle>();
  const requests: Recorded[] = [];
  const fake = {
    passphrase,
    apiVersion: API_VERSION,
    formats: [...FORMATS] as readonly number[],
    indexVersion: INDEX_VERSION as number | undefined,
    conflictOnce: false,
    reviewOutages: 0,
  };

  const publish = async (
    id: string,
    body: Buffer,
    publisher: string,
    res: ServerResponse,
  ): Promise<void> => {
    const files = await readArchive(new Uint8Array(body));
    if (!files.ok)
      return refuse(res, 400, files.error.code, files.error.message);
    const findings = checkBundle(files.value);
    if (!passes(findings))
      return refuse(res, 400, 'invalid-bundle', 'the bundle has errors', {
        findings,
      });
    const bundle = readBundleJson(
      textOf(files.value.get('bundle.json') as Uint8Array),
    );
    if (!bundle.ok)
      return refuse(res, 400, 'invalid-bundle', bundle.error.message);
    if (bundle.value.id !== id)
      return refuse(res, 400, 'id-mismatch', 'the id differs');
    const stored = bundles.get(id) ?? {
      versions: [],
      status: bundle.value.status,
      threads: [],
      reviews: [],
    };
    if (
      fake.conflictOnce ||
      bundle.value.version !== stored.versions.length + 1
    ) {
      fake.conflictOnce = false;
      return refuse(res, 409, 'version-conflict', 'not the next version', {
        latest: stored.versions.length,
      });
    }
    for (const address of bundle.value.addresses ?? []) {
      const thread = stored.threads.find((t) => t.id === address.comment);
      if (thread === undefined)
        return refuse(res, 422, 'unknown-comment', address.comment);
      if (thread.state !== 'open')
        return refuse(res, 422, 'comment-not-open', address.comment);
    }
    const version = bundle.value.version;
    stored.versions.push({
      bundle: bundle.value,
      files: files.value,
      archive: new Uint8Array(body),
      publisher,
      publishedAt: AT(),
    });
    stored.status = bundle.value.status;
    for (const address of bundle.value.addresses ?? []) {
      const index = stored.threads.findIndex((t) => t.id === address.comment);
      const thread = stored.threads[index] as Thread;
      stored.threads[index] = {
        ...thread,
        state: 'resolved',
        resolvedIn: version,
        replies: [
          ...thread.replies,
          {
            id: `r_${randomBytes(4).toString('hex')}`,
            author: { name: publisher, kind: 'agent' },
            body: address.reply,
            createdAt: AT(),
            kind: 'resolved',
            version,
          },
        ],
      };
    }
    bundles.set(id, stored);
    json(res, 201, {
      id,
      version,
      url: `/c/${id}/v/${version}`,
      warnings: findings,
    });
  };

  const threadAction = async (
    stored: StoredBundle,
    cid: string,
    action: string,
    body: unknown,
    author: string,
    res: ServerResponse,
  ): Promise<void> => {
    const index = stored.threads.findIndex((t) => t.id === cid);
    if (index === -1) return refuse(res, 404, 'not-found', cid);
    const thread = stored.threads[index] as Thread;
    const text =
      action === 'replies'
        ? parse(textBodySchema, body, res)?.body
        : parse(resolveBodySchema, body, res)?.reply;
    if (action === 'replies' && text === undefined) return;
    const reply = (
      kind: 'reply' | 'resolved' | 'reopened',
      replyBody: string,
    ) => ({
      id: `r_${randomBytes(4).toString('hex')}`,
      author: { name: author, kind: 'agent' as const },
      body: replyBody,
      createdAt: AT(),
      kind,
    });
    const replies = [...thread.replies];
    if (action === 'replies') replies.push(reply('reply', text as string));
    else {
      if (text !== undefined) replies.push(reply('reply', text));
      replies.push(reply(action === 'resolve' ? 'resolved' : 'reopened', ''));
    }
    const { resolvedIn: _r, ...rest } = thread;
    stored.threads[index] = {
      ...rest,
      replies,
      state:
        action === 'resolve'
          ? 'resolved'
          : action === 'reopen'
            ? 'open'
            : thread.state,
    };
    json(res, 200, stored.threads[index]);
  };

  const reviews = (
    stored: StoredBundle,
    query: URLSearchParams,
    req: IncomingMessage,
    res: ServerResponse,
  ): void => {
    const q = parse(reviewsQuerySchema, Object.fromEntries(query), res);
    if (q === undefined) return;
    const after = (): Review[] =>
      stored.reviews.filter((r) => r.round > (q.after ?? 0));
    if (after().length > 0 || (q.wait ?? 0) === 0)
      return json(res, 200, { reviews: after() });
    const done = (): void => {
      clearTimeout(timer);
      waiting.delete(done);
      if (after().length > 0) json(res, 200, { reviews: after() });
      else json(res, 204);
    };
    const timer = setTimeout(done, (q.wait ?? 0) * 1000);
    waiting.add(done);
    req.on('close', () => {
      clearTimeout(timer);
      waiting.delete(done);
    });
  };

  const route = async (
    req: IncomingMessage,
    res: ServerResponse,
    body: Buffer,
  ): Promise<void> => {
    const url = new URL(req.url ?? '/', 'http://fake');
    const parts = url.pathname
      .split('/')
      .filter((p) => p !== '')
      .map(decodeURIComponent);
    const method = req.method ?? 'GET';
    if (method === 'POST' && url.pathname === '/api/tokens') {
      const input = parse(
        createTokenBodySchema,
        JSON.parse(body.toString()),
        res,
      );
      if (input === undefined) return;
      if (input.passphrase !== fake.passphrase)
        return refuse(res, 401, 'wrong-passphrase', 'wrong passphrase');
      const token = `cbt_${randomBytes(16).toString('hex')}`;
      const id = `t_${randomBytes(4).toString('hex')}`;
      tokens.set(token, { id, name: input.name });
      return json(res, 201, { id, name: input.name, token, createdAt: AT() });
    }
    if (url.pathname === '/api/meta')
      return json(res, 200, {
        serverVersion: '0.0.0-fake',
        apiVersion: fake.apiVersion,
        formats: fake.formats,
        limits: LIMITS,
        ...(fake.indexVersion === undefined
          ? {}
          : { indexVersion: fake.indexVersion }),
      });
    const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const caller = tokens.get(bearer);
    if (caller === undefined)
      return refuse(res, 401, 'unauthenticated', 'no valid credential');
    if (method === 'DELETE' && url.pathname === '/api/session') {
      tokens.delete(bearer);
      return json(res, 204);
    }
    if (method === 'DELETE' && parts[1] === 'tokens') {
      for (const [token, info] of tokens)
        if (info.id === parts[2]) tokens.delete(token);
      return json(res, 204);
    }
    if (parts[1] !== 'bundles' || parts[2] === undefined)
      return refuse(res, 404, 'not-found', url.pathname);
    const id = parts[2];
    if (method === 'POST' && parts[3] === 'versions')
      return publish(id, body, caller.name, res);
    const stored = bundles.get(id);
    if (stored === undefined)
      return refuse(res, 404, 'not-found', `no bundle ${id}`);
    if (parts.length === 3 && method === 'GET')
      return json(res, 200, detailOf(id, stored));
    if (parts.length === 3 && method === 'PATCH') {
      const input = parse(statusBodySchema, JSON.parse(body.toString()), res);
      if (input === undefined) return;
      stored.status = input.status;
      return json(res, 200, detailOf(id, stored));
    }
    if (parts[3] === 'versions') {
      const version = stored.versions[Number(parts[4]) - 1];
      if (version === undefined)
        return refuse(res, 404, 'not-found', 'no such version');
      if (parts[5] === 'archive') {
        res.writeHead(200, { 'content-type': 'application/gzip' });
        return void res.end(version.archive);
      }
      return json(res, 200, {
        bundle: version.bundle,
        index: indexBundle(version.files).index,
        meta: {
          publishedAt: version.publishedAt,
          sha256: '0'.repeat(64),
          size: version.archive.length,
          publisher: { name: version.publisher, kind: 'agent' },
          warnings: [],
        },
      });
    }
    if (parts[3] === 'comments' && parts[4] === undefined) {
      const q = parse(
        threadsQuerySchema,
        Object.fromEntries(url.searchParams),
        res,
      );
      if (q === undefined) return;
      const version = q.version ?? stored.versions.length;
      const threads = stored.threads
        .filter((t) => (q.state ?? 'all') === 'all' || t.state === q.state)
        .map((t) =>
          t.placement.version === version
            ? t
            : {
                ...t,
                placement: {
                  version,
                  result: 'same' as const,
                  target: t.anchor.target,
                },
              },
        );
      return json(res, 200, { threads });
    }
    if (parts[3] === 'comments' && parts[4] !== undefined && method === 'POST')
      return threadAction(
        stored,
        parts[4],
        parts[5] ?? '',
        JSON.parse(body.toString() || '{}'),
        caller.name,
        res,
      );
    if (parts[3] === 'reviews' && method === 'GET' && fake.reviewOutages > 0) {
      fake.reviewOutages -= 1;
      res.writeHead(503, { 'content-type': 'text/html' });
      res.end('<html>Service Unavailable</html>');
      return;
    }
    if (parts[3] === 'reviews' && method === 'GET')
      return reviews(stored, url.searchParams, req, res);
    return refuse(res, 404, 'not-found', url.pathname);
  };

  const server = createServer((req, res) => {
    void (async () => {
      const body = await readBody(req);
      requests.push({
        method: req.method ?? 'GET',
        path: req.url ?? '/',
        headers: req.headers,
        body: body.toString('latin1'),
      });
      try {
        await route(req, res, body);
      } catch (error) {
        refuse(
          res,
          500,
          'internal',
          error instanceof Error ? error.message : String(error),
        );
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const stored = (id: string): StoredBundle => {
    const found = bundles.get(id);
    if (found === undefined) throw new Error(`no bundle ${id} on the fake`);
    return found;
  };

  return Object.assign(fake, {
    url: `http://127.0.0.1:${port}`,
    requests,
    bundles,
    revokeTokens: () => tokens.clear(),
    tokenCount: () => tokens.size,
    addToken: (token: string, name: string) =>
      void tokens.set(token, { id: 't_given', name }),
    comment: (
      id: string,
      input: {
        version: number;
        target: string;
        body: string;
        placement?: Thread['placement'];
        choice?: { option: string };
      },
    ): Thread => {
      const bundle = stored(id);
      const files = (bundle.versions[input.version - 1] as StoredVersion).files;
      const { index, parts } = indexBundle(files);
      const read = readTarget(index, parts, input.target);
      const target = read.ok ? read.value : undefined;
      const snapshot = target?.text ?? '';
      const options = target?.options;
      const picked = options?.find((o) => o.id === input.choice?.option);
      if (input.choice !== undefined && picked === undefined)
        throw new Error(`no option ${input.choice.option} on ${input.target}`);
      const thread: Thread = {
        id: `c_${randomBytes(6).toString('hex')}`,
        anchor: {
          version: input.version,
          target: input.target,
          snapshot,
          ...(options === undefined ? {} : { options }),
        },
        ...(picked === undefined
          ? {}
          : { choice: { option: picked.id, label: picked.label } }),
        author: OWNER,
        body: input.body,
        createdAt: AT(),
        draft: false,
        state: 'open',
        replies: [],
        placement: input.placement ?? {
          version: input.version,
          result: 'same',
          target: input.target,
        },
      };
      bundle.threads.push(thread);
      return thread;
    },
    review: (
      id: string,
      input: { verdict: Review['verdict']; body?: string },
    ): Review => {
      const bundle = stored(id);
      const reviewed = new Set(bundle.reviews.flatMap((r) => r.threads));
      const review: Review = {
        round: bundle.reviews.length + 1,
        version: bundle.versions.length,
        verdict: input.verdict,
        ...(input.body === undefined ? {} : { body: input.body }),
        author: OWNER,
        createdAt: AT(),
        threads: bundle.threads
          .filter((t) => !reviewed.has(t.id))
          .map((t) => t.id),
      };
      bundle.reviews.push(review);
      if (input.verdict === 'request-changes')
        bundle.status = 'changes-requested';
      if (input.verdict === 'approve') {
        bundle.status = 'approved';
        bundle.approvedVersion = review.version;
      }
      for (const done of [...waiting]) done();
      return review;
    },
    close: async () => {
      for (const done of [...waiting]) done();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  });
};
