import { InjectionToken, type Provider } from '@angular/core';
import {
  anchorPartsOf,
  compareVersions,
  FORMATS,
  INDEX_VERSION,
  LIMITS,
  phaseOf,
  type Option,
} from '@changebook/format';
import {
  API_VERSION,
  bundleListQuerySchema,
  createCommentBodySchema,
  createReviewBodySchema,
  CSRF_HEADER,
  editCommentBodySchema,
  loginBodySchema,
  resolveBodySchema,
  textBodySchema,
  type ApiEvent,
  type BundleDetail,
  type BundleSummary,
  type Choice,
  type MetaAnswer,
  type Reply,
  type Review,
  type Thread,
} from '@changebook/format/contract';

import { OPEN_STATUSES } from '../change-list';
import { API_FETCH, EVENT_SOURCE, type EventSourceLike } from '../transport';
import {
  OWNER,
  placeThread,
  seedChanges,
  sourceOf,
  type MockChange,
} from './mock-data';

/** How the mock starts. */
export interface MockOptions {
  /** The passphrase it accepts; `changebook` by default. */
  readonly passphrase?: string;
  /** Start with a session (specs of pages behind the login); false by default. */
  readonly signedIn?: boolean;
  /** Delay of every answer in ms (to see loading states); 0 by default. */
  readonly latency?: number;
}

/** Wrong passphrases before the mock answers 429, as the server does per address (add-api D5). */
const ATTEMPTS = 5;
const WAIT_SECONDS = 600;

const json = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });

const refuse = (
  status: number,
  code: string,
  message: string,
  headers?: Record<string, string>,
  details?: unknown,
): Response =>
  json(
    status,
    { code, message, ...(details === undefined ? {} : { details }) },
    headers,
  );

const noContent = (): Response => new Response(null, { status: 204 });

const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
const randomId = (): string =>
  `c_${Array.from({ length: 10 }, () => ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)]).join('')}`;

/** The closing reply of a resolve or reopen body, or none. */
const replyOf = (body: unknown): string => {
  const parsed = resolveBodySchema.safeParse(body ?? {});
  return parsed.success ? (parsed.data.reply ?? '') : '';
};

const reply = (kind: Reply['kind'], body: string): Reply => ({
  id: `r_${Date.now().toString(36)}`,
  author: OWNER,
  body,
  createdAt: new Date().toISOString(),
  kind,
});

/** A fake `EventSource` the mock pushes its events into. */
class MockEventSource implements EventSourceLike {
  readonly #listeners = new Map<string, Set<(event: Event) => void>>();
  readonly #sources: Set<MockEventSource>;
  #closed = false;

  constructor(sources: Set<MockEventSource>) {
    this.#sources = sources;
    sources.add(this);
    queueMicrotask(() => this.dispatch(new Event('open')));
  }

  addEventListener(type: string, listener: (event: Event) => void): void {
    const set = this.#listeners.get(type) ?? new Set();
    set.add(listener);
    this.#listeners.set(type, set);
  }

  close(): void {
    this.#closed = true;
    this.#sources.delete(this);
  }

  dispatch(event: Event): void {
    if (this.#closed) return;
    for (const listener of this.#listeners.get(event.type) ?? [])
      listener(event);
  }
}

/**
 * The mock API (add-web 1.4): the API of `@changebook/format/contract` in memory, fed by the example bundles
 * (`hello-name` in two versions with an answered and an open thread) and one change per other status. It checks
 * the session and the CSRF header like the server, answers in the contract's shapes, and sends events. For the dev
 * server (`npx nx serve web -c mock`, passphrase `changebook`) and for specs (`provideMockApi()`).
 */
export class MockServer {
  readonly changes: MockChange[] = seedChanges();
  readonly #sources = new Set<MockEventSource>();
  signedIn: boolean;
  /** The one-time login codes not used yet (what `changebook open` asks the server for). */
  readonly loginCodes = new Set<string>();
  #wrong = 0;
  readonly #passphrase: string;
  readonly #latency: number;

  constructor(options: MockOptions = {}) {
    this.#passphrase = options.passphrase ?? 'changebook';
    this.signedIn = options.signedIn ?? false;
    this.#latency = options.latency ?? 0;
  }

  /** The fake `fetch`. */
  readonly fetch = async (
    input: string,
    init: RequestInit = {},
  ): Promise<Response> => {
    if (this.#latency > 0)
      await new Promise((resolve) => setTimeout(resolve, this.#latency));
    const url = new URL(input, 'http://mock.local');
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const body: unknown =
      typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    if (method !== 'GET' && headers.get(CSRF_HEADER) !== '1')
      return refuse(403, 'csrf', 'A change needs the X-Changebook header.');
    return this.#route(method, url, body);
  };

  /** Opens a fake event stream. */
  readonly openEvents = (): EventSourceLike =>
    new MockEventSource(this.#sources);

  /** Sends an event to every open stream. */
  emit(event: ApiEvent): void {
    const { type, ...data } = event;
    for (const source of this.#sources)
      source.dispatch(new MessageEvent(type, { data: JSON.stringify(data) }));
  }

  /** Breaks and reopens every stream, as after a server restart. */
  reconnect(): void {
    for (const source of this.#sources) {
      source.dispatch(new Event('error'));
      source.dispatch(new Event('open'));
    }
  }

  /** Publishes the latest version of a change again as the next one (to try the new-version notice). */
  publishAgain(id: string): number | undefined {
    const change = this.changes.find((c) => c.id === id);
    const latest = change?.versions.at(-1);
    if (change === undefined || latest === undefined) return undefined;
    const version = latest.bundle.version + 1;
    const at = new Date().toISOString();
    const bundle = {
      ...latest.bundle,
      version,
      versionNote: 'Published again by the mock.',
    };
    change.versions.push({
      ...latest,
      index: { ...latest.index, bundle },
      bundle,
      meta: { ...latest.meta, publishedAt: at },
    });
    change.updatedAt = at;
    this.emit({ type: 'version-published', id, version });
    return version;
  }

  #route(method: string, url: URL, body: unknown): Response {
    const path = url.pathname;
    if (path === '/api/health') return json(200, { ok: true });
    if (path === '/api/meta')
      return json(200, {
        serverVersion: '0.0.0-mock',
        apiVersion: API_VERSION,
        formats: [...FORMATS],
        limits: { ...LIMITS },
        indexVersion: INDEX_VERSION,
      } satisfies MetaAnswer);
    if (path === '/api/session') return this.#session(method, body);
    if (!this.signedIn) return refuse(401, 'unauthorized', 'Log in first.');
    if (path === '/api/bundles' && method === 'GET') return this.#list(url);
    const match = /^\/api\/bundles\/([^/]+)(\/.*)?$/.exec(path);
    const id = decodeURIComponent(match?.[1] ?? '');
    const change = this.changes.find((c) => c.id === id);
    if (match === null || change === undefined)
      return refuse(404, 'not-found', 'No such change.');
    return this.#change(method, change, match[2] ?? '', url, body);
  }

  #session(method: string, body: unknown): Response {
    if (method === 'GET')
      return this.signedIn
        ? json(200, { kind: 'session', name: OWNER.name })
        : refuse(401, 'unauthorized', 'Log in first.');
    if (method === 'DELETE') {
      this.signedIn = false;
      return noContent();
    }
    if (this.#wrong >= ATTEMPTS)
      return refuse(429, 'rate-limited', 'Too many attempts.', {
        'Retry-After': String(WAIT_SECONDS),
      });
    const parsed = loginBodySchema.safeParse(body);
    const right =
      parsed.success &&
      ('code' in parsed.data
        ? this.loginCodes.delete(parsed.data.code)
        : parsed.data.passphrase === this.#passphrase);
    if (!right) {
      this.#wrong += 1;
      return refuse(401, 'wrong-passphrase', 'That passphrase is not right.');
    }
    this.#wrong = 0;
    this.signedIn = true;
    return noContent();
  }

  #summary(change: MockChange): BundleSummary {
    const latest = change.versions.at(-1);
    if (latest === undefined) throw new Error(`${change.id} has no version`);
    const first = change.versions[0] ?? latest;
    const { name, branch } = latest.bundle.repo;
    return {
      id: change.id,
      title: latest.bundle.title,
      summary: latest.bundle.summary,
      repo: { name, ...(branch === undefined ? {} : { branch }) },
      status: change.status,
      phase: phaseOf(latest.bundle),
      latestVersion: latest.bundle.version,
      author: latest.bundle.author,
      createdAt: first.meta.publishedAt,
      updatedAt: change.updatedAt,
      openThreads: change.threads.filter((t) => t.state === 'open' && !t.draft)
        .length,
      ...(change.approvedVersion === undefined
        ? {}
        : { approvedVersion: change.approvedVersion }),
    };
  }

  #list(url: URL): Response {
    const query = bundleListQuerySchema.safeParse(
      Object.fromEntries(url.searchParams),
    );
    if (!query.success)
      return refuse(400, 'bad-query', 'The filters are not valid.');
    const { status = 'open', repo, q } = query.data;
    const needle = q?.toLowerCase();
    const bundles = this.changes
      .map((change) => this.#summary(change))
      .filter((s) =>
        status === 'all'
          ? true
          : status === 'open'
            ? OPEN_STATUSES.includes(s.status)
            : s.status === status,
      )
      .filter((s) => repo === undefined || s.repo.name === repo)
      .filter(
        (s) =>
          needle === undefined ||
          `${s.title} ${s.summary} ${s.id}`.toLowerCase().includes(needle),
      );
    return json(200, { bundles });
  }

  #detail(change: MockChange): BundleDetail {
    return {
      ...this.#summary(change),
      versions: change.versions.map((v) => ({
        version: v.bundle.version,
        phase: phaseOf(v.bundle),
        publishedAt: v.meta.publishedAt,
        publisher: v.meta.publisher.name,
        title: v.bundle.title,
        ...(v.bundle.versionNote === undefined
          ? {}
          : { versionNote: v.bundle.versionNote }),
        addresses: (v.bundle.addresses ?? []).map((a) => a.comment),
        base: v.bundle.base,
        head: v.bundle.head,
        files: v.bundle.files.length,
        additions: v.bundle.files.reduce(
          (sum, f) => sum + (f.additions ?? 0),
          0,
        ),
        deletions: v.bundle.files.reduce(
          (sum, f) => sum + (f.deletions ?? 0),
          0,
        ),
        warnings: v.meta.warnings.length,
      })),
      reviews: change.reviews,
    };
  }

  #change(
    method: string,
    change: MockChange,
    rest: string,
    url: URL,
    body: unknown,
  ): Response {
    if (rest === '' && method === 'GET') return json(200, this.#detail(change));
    if (rest === '' && method === 'DELETE') return this.#delete(change, url);
    const version = /^\/versions\/(\d+)(?:\/(files|diff)\/(.+))?$/.exec(rest);
    if (version !== null && method === 'GET')
      return this.#version(
        change,
        Number(version[1]),
        version[2] as 'files' | 'diff' | undefined,
        version[3],
      );
    if (rest === '/compare' && method === 'GET')
      return this.#compare(change, url);
    if (rest === '/comments' && method === 'GET')
      return this.#threads(change, url);
    if (rest === '/comments' && method === 'POST')
      return this.#comment(change, body);
    const comment = /^\/comments\/([^/]+)(\/replies|\/resolve|\/reopen)?$/.exec(
      rest,
    );
    if (comment !== null)
      return this.#thread(
        method,
        change,
        decodeURIComponent(comment[1] ?? ''),
        comment[2],
        body,
      );
    if (rest === '/reviews' && method === 'GET')
      return json(200, { reviews: change.reviews });
    if (rest === '/reviews' && method === 'POST')
      return this.#review(change, body);
    return refuse(404, 'not-found', 'No such route.');
  }

  /**
   * A version (its skeleton), one of its files raw (`files/<path>`), or one touched file's diff (`diff/<path>`,
   * lean-version-index D3). Paths are looked up, never joined.
   */
  #version(
    change: MockChange,
    n: number,
    route?: 'files' | 'diff',
    file?: string,
  ): Response {
    const found = change.versions.find((v) => v.bundle.version === n);
    if (found === undefined)
      return refuse(404, 'not-found', 'No such version.');
    if (route === undefined || file === undefined) {
      return json(200, {
        bundle: found.bundle,
        index: found.index,
        meta: found.meta,
      });
    }
    const path = file.split('/').map(decodeURIComponent).join('/');
    if (route === 'diff') {
      const touched = found.index.files.some((f) => f.path === path);
      const diff = touched ? found.parts(path)?.diff : undefined;
      return diff === undefined
        ? refuse(404, 'not-found', 'The version does not touch that file.')
        : json(200, { path, diff });
    }
    const bytes = found.files.get(path);
    return bytes === undefined
      ? refuse(404, 'not-found', 'No such file.')
      : new Response(new Uint8Array(bytes), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
  }

  #delete(change: MockChange, url: URL): Response {
    if (url.searchParams.get('confirm') !== change.id)
      return refuse(
        400,
        'confirm-mismatch',
        'The confirmation does not name this change.',
      );
    this.changes.splice(this.changes.indexOf(change), 1);
    this.emit({ type: 'bundle-deleted', id: change.id });
    return noContent();
  }

  #compare(change: MockChange, url: URL): Response {
    const at = (name: string): MockChange['versions'][number] | undefined =>
      change.versions.find(
        (v) => v.bundle.version === Number(url.searchParams.get(name)),
      );
    const from = at('from');
    const to = at('to');
    if (from === undefined || to === undefined)
      return refuse(404, 'not-found', 'No such version.');
    const result = compareVersions(
      sourceOf(from),
      sourceOf(to),
      change.versions.map((v) => v.bundle),
    );
    return result.ok
      ? json(200, result.value)
      : refuse(400, result.error.code, result.error.message);
  }

  #threads(change: MockChange, url: URL): Response {
    const shown = Number(
      url.searchParams.get('version') ?? change.versions.at(-1)?.bundle.version,
    );
    const state = url.searchParams.get('state') ?? 'open';
    const threads = change.threads
      .filter((t) => t.anchor.version <= shown)
      .filter((t) => state === 'all' || t.state === state)
      .map((t) => placeThread(t, change.versions, shown));
    return json(200, { threads });
  }

  #comment(change: MockChange, body: unknown): Response {
    const parsed = createCommentBodySchema.safeParse(body);
    if (!parsed.success)
      return refuse(400, 'bad-body', 'The comment is not valid.');
    const { version, target, quote, choice, draft = true } = parsed.data;
    const made = change.versions.find((v) => v.bundle.version === version);
    if (made === undefined) return refuse(404, 'not-found', 'No such version.');
    const parts = anchorPartsOf(sourceOf(made), target, quote);
    if (!parts.ok) return refuse(400, parts.error.code, parts.error.reason);
    const { snapshot, options } = parts.value;
    const picked =
      choice === undefined
        ? undefined
        : this.#pick(change, version, target, options, choice.option);
    if (picked instanceof Response) return picked;
    const thread: Thread = {
      id: randomId(),
      anchor: {
        version,
        target,
        snapshot,
        ...(quote === undefined ? {} : { quote }),
        ...(picked === undefined || options === undefined ? {} : { options }),
      },
      author: OWNER,
      body: parsed.data.body ?? '',
      createdAt: new Date().toISOString(),
      draft,
      state: 'open',
      replies: [],
      placement: { version, result: 'same', target },
      ...(picked === undefined ? {} : { choice: picked }),
    };
    change.threads.push(thread);
    if (!draft)
      this.emit({ type: 'thread-changed', id: change.id, threadId: thread.id });
    return json(201, thread);
  }

  /**
   * A pick checked as the server checks it (add-list-items-and-quick-decisions D7): the target has options, the
   * option is one of them, and no draft decision of the caller nor an open decision thread sits on the target in
   * that version (`decision-exists`). Answers the choice with its label, or the refusal.
   */
  #pick(
    change: MockChange,
    version: number,
    target: string,
    options: readonly Option[] | undefined,
    option: string,
  ): Choice | Response {
    if (options === undefined || options.length === 0)
      return refuse(422, 'no-options', 'That place asks no decision.');
    const found = options.find((o) => o.id === option);
    if (found === undefined)
      return refuse(422, 'unknown-option', 'No such option there.', undefined, {
        options: options.map((o) => o.id),
      });
    const taken = change.threads
      .filter((t) => t.choice !== undefined && t.anchor.version <= version)
      .map((t) => placeThread(t, change.versions, version))
      .find(
        (t) =>
          (t.placement.target ?? t.anchor.target) === target &&
          (t.draft
            ? t.anchor.version === version
            : t.state === 'open' &&
              (t.placement.result === 'same' ||
                t.placement.result === 'moved')),
      );
    if (taken !== undefined)
      return refuse(
        409,
        'decision-exists',
        'There is a pick on that place already; change it instead.',
        undefined,
        { thread: taken.id },
      );
    return { option: found.id, label: found.label };
  }

  #thread(
    method: string,
    change: MockChange,
    id: string,
    action: string | undefined,
    body: unknown,
  ): Response {
    const at = change.threads.findIndex((t) => t.id === id);
    const thread = change.threads[at];
    if (thread === undefined)
      return refuse(404, 'not-found', 'No such thread.');
    if (action === undefined && method === 'DELETE' && thread.draft) {
      change.threads.splice(at, 1);
      return noContent();
    }
    const text = textBodySchema.safeParse(body);
    if (action === undefined && method === 'PATCH' && thread.draft)
      return this.#edit(change, at, thread, body);
    const next = ((): Thread | undefined => {
      if (action === '/replies' && text.success)
        return {
          ...thread,
          replies: [...thread.replies, reply('reply', text.data.body)],
        };
      if (action === '/resolve')
        return {
          ...thread,
          state: 'resolved',
          replies: [...thread.replies, reply('resolved', replyOf(body))],
        };
      if (action === '/reopen')
        return {
          ...thread,
          state: 'open',
          replies: [...thread.replies, reply('reopened', '')],
        };
      return undefined;
    })();
    if (next === undefined)
      return refuse(400, 'bad-request', 'That does not apply to this thread.');
    change.threads[at] = next;
    this.emit({ type: 'thread-changed', id: change.id, threadId: id });
    return json(200, next);
  }

  /** `PATCH` of an own draft: a new body, a new choice among the options it was made with, or both (D7). */
  #edit(
    change: MockChange,
    at: number,
    thread: Thread,
    body: unknown,
  ): Response {
    const parsed = editCommentBodySchema.safeParse(body);
    if (!parsed.success)
      return refuse(400, 'bad-body', 'The change is not valid.');
    const { body: text, choice } = parsed.data;
    let picked: Choice | undefined;
    if (choice !== undefined) {
      const options = thread.anchor.options;
      if (thread.choice === undefined || options === undefined)
        return refuse(422, 'no-options', 'That comment is no decision.');
      const found = options.find((o) => o.id === choice.option);
      if (found === undefined)
        return refuse(
          422,
          'unknown-option',
          'No such option there.',
          undefined,
          { options: options.map((o) => o.id) },
        );
      picked = { option: found.id, label: found.label };
    }
    const next: Thread = {
      ...thread,
      ...(text === undefined ? {} : { body: text }),
      ...(picked === undefined ? {} : { choice: picked }),
    };
    change.threads[at] = next;
    this.emit({ type: 'thread-changed', id: change.id, threadId: thread.id });
    return json(200, next);
  }

  #review(change: MockChange, body: unknown): Response {
    const parsed = createReviewBodySchema.safeParse(body);
    if (!parsed.success)
      return refuse(400, 'bad-body', 'The review is not valid.');
    const round = change.reviews.length + 1;
    const drafts = change.threads.filter((t) => t.draft);
    for (const draft of drafts)
      change.threads[change.threads.indexOf(draft)] = {
        ...draft,
        draft: false,
        review: round,
      };
    const review: Review = {
      round,
      version: parsed.data.version,
      verdict: parsed.data.verdict,
      ...(parsed.data.body === undefined ? {} : { body: parsed.data.body }),
      author: OWNER,
      createdAt: new Date().toISOString(),
      threads: drafts.map((d) => d.id),
    };
    change.reviews.push(review);
    if (parsed.data.verdict === 'approve') {
      change.status = 'approved';
      change.approvedVersion = parsed.data.version;
    }
    if (parsed.data.verdict === 'request-changes')
      change.status = 'changes-requested';
    this.emit({ type: 'review-submitted', id: change.id, round });
    this.emit({ type: 'status-changed', id: change.id, status: change.status });
    return json(201, review);
  }
}

/** The mock server of the running app (to drive it from a spec or the browser console). */
export const MOCK_SERVER = new InjectionToken<MockServer>('MOCK_SERVER');

/** Runs the web against the mock API instead of the server: for the dev server's `mock` configuration and specs. */
export const provideMockApi = (options: MockOptions = {}): Provider[] => {
  const server = new MockServer(options);
  return [
    { provide: MOCK_SERVER, useValue: server },
    { provide: API_FETCH, useValue: server.fetch },
    { provide: EVENT_SOURCE, useValue: server.openEvents },
  ];
};
