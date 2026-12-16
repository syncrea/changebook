import {
  INDEX_VERSION,
  type Review,
  type Thread,
  type VersionIndex,
} from '@changebook/format';
import {
  apiPaths,
  bundleDetailSchema,
  MAX_WAIT_SECONDS,
  reviewListSchema,
  threadListSchema,
  threadsQuerySchema,
  versionAnswerSchema,
} from '@changebook/format/contract';

import {
  readState,
  updateState,
  type BundleFolder,
} from '../lib/bundle-folder.js';
import {
  createClient,
  ServerError,
  Unreachable,
  type Client,
} from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import {
  decisionOf,
  formatThread,
  versionsToIndex,
  type Decision,
  type IndexOf,
} from '../lib/places.js';

/** The options of `changebook comments`. */
export interface CommentsOptions {
  readonly state?: string;
  readonly version?: number;
  readonly json?: boolean;
  /** Seconds to wait for the next review; `true` for the default. */
  readonly wait?: number | true;
  readonly server?: string;
}

/** How long `--wait` waits by default, in seconds. */
export const DEFAULT_WAIT_SECONDS = 600;

/** The bundle a feedback command reads: its id and, when there is one, its folder (for what it has seen). */
export interface FeedbackBundle {
  readonly id: string;
  readonly folder?: BundleFolder;
}

const fetchThreads = async (
  client: Client,
  id: string,
  query: { readonly state?: string; readonly version?: number },
): Promise<readonly Thread[]> =>
  (
    await client.call('GET', apiPaths.comments(id), {
      query,
      schema: threadListSchema,
    })
  ).data?.threads ?? [];

/**
 * Why this CLI cannot read the indexes of a server that serves `served` (lean-version-index, "An old CLI against a
 * new server"): a newer one needs a newer plugin, an older one (or none named: a server before the change) a newer
 * server.
 */
export const indexProblem = (
  served: number | undefined,
): string | undefined => {
  if (served === INDEX_VERSION) return undefined;
  const serves =
    served === undefined
      ? `indexes older than version ${INDEX_VERSION}`
      : `indexes of version ${served}`;
  return `the server serves ${serves}, this CLI reads ${INDEX_VERSION}: ${served !== undefined && served > INDEX_VERSION ? 'update the plugin: changebook self-update' : 'update the server'}`;
};

/** Reads the indexes the threads' places need, once per version, from a server whose indexes this CLI reads. */
const indexesFor = async (
  client: Client,
  id: string,
  threads: readonly Thread[],
): Promise<IndexOf> => {
  const indexes = new Map<number, VersionIndex>();
  const versions = versionsToIndex(threads);
  if (versions.length > 0) {
    const problem = indexProblem((await client.meta()).indexVersion);
    if (problem !== undefined) fail(EXIT.refused, problem);
  }
  for (const version of versions) {
    const answer = await client.call('GET', apiPaths.version(id, version), {
      schema: versionAnswerSchema,
      allow: [404],
    });
    if (answer.data !== undefined) indexes.set(version, answer.data.index);
  }
  return (version) => indexes.get(version);
};

const printThreads = async (
  ctx: Context,
  client: Client,
  id: string,
  threads: readonly Thread[],
): Promise<void> => {
  const indexOf = await indexesFor(client, id, threads);
  for (const thread of threads) ctx.out(`${formatThread(thread, indexOf)}\n`);
};

/** A thread as `--json` gives it: the contract's thread and, for a decision, the `decision` an agent reads. */
export type JsonThread = Thread & { readonly decision?: Decision };

/** Adds `decision` to a thread with a choice (add-list-items-and-quick-decisions D10). */
export const jsonThread = (thread: Thread): JsonThread => {
  const decision = decisionOf(thread);
  return decision === undefined ? thread : { ...thread, decision };
};

/** A review's heading line. */
export const reviewLine = (review: Review): string =>
  `review ${review.round} on v${review.version}: ${review.verdict} by ${review.author.name} (${review.threads.length} threads)`;

/** A review's heading and, when it has one, its body (the owner's overall comment). */
const reviewText = (review: Review): string =>
  review.body === undefined
    ? reviewLine(review)
    : `${reviewLine(review)}\n${review.body}`;

/**
 * The reviews plain `changebook comments` shows next to the threads, so a relayed review is never lost: every
 * review sent since the latest version was published (its verdict and body, even an approve with no thread), and
 * every earlier review with a thread among the listed ones; with `--state all`, every review. In round order.
 * The folder counts what it shows as seen, so `--wait` afterwards waits for the next review.
 */
export const reviewsToShow = (
  reviews: readonly Review[],
  latestPublishedAt: string | undefined,
  threads: readonly Thread[],
  state: 'open' | 'resolved' | 'all',
): readonly Review[] => {
  if (state === 'all') return reviews;
  const since =
    latestPublishedAt === undefined ? 0 : Date.parse(latestPublishedAt);
  const listed = new Set(threads.map((t) => t.id));
  return reviews.filter(
    (r) =>
      Date.parse(r.createdAt) >= since ||
      r.threads.some((id) => listed.has(id)),
  );
};

const fetchReviews = async (
  client: Client,
  id: string,
): Promise<{
  readonly reviews: readonly Review[];
  readonly latestPublishedAt?: string;
}> => {
  const detail = (
    await client.call('GET', apiPaths.bundle(id), {
      schema: bundleDetailSchema,
    })
  ).data;
  const latest = detail?.versions.find(
    (v) => v.version === detail.latestVersion,
  );
  return {
    reviews: detail?.reviews ?? [],
    ...(latest === undefined ? {} : { latestPublishedAt: latest.publishedAt }),
  };
};

const printReviews = async (
  ctx: Context,
  client: Client,
  bundle: FeedbackBundle,
  reviews: readonly Review[],
  json: boolean,
): Promise<void> => {
  const all = await fetchThreads(client, bundle.id, { state: 'all' });
  const threadsOf = (review: Review): readonly Thread[] =>
    all.filter((t) => review.threads.includes(t.id));
  if (json)
    ctx.out(
      JSON.stringify(
        {
          reviews: reviews.map((r) => ({
            ...r,
            threads: threadsOf(r).map(jsonThread),
          })),
        },
        null,
        2,
      ),
    );
  else
    for (const review of reviews) {
      ctx.out(reviewText(review));
      ctx.out('');
      await printThreads(ctx, client, bundle.id, threadsOf(review));
    }
  await markSeen(bundle, reviews);
};

/**
 * Records in the bundle folder that the reviews just printed were seen, so a later `--wait` waits for the next one
 * instead of printing them again. Never lowers the mark: plain `comments` may print an older review beside newer ones.
 */
const markSeen = async (
  bundle: FeedbackBundle,
  reviews: readonly Review[],
): Promise<void> => {
  if (bundle.folder === undefined || reviews.length === 0) return;
  const seen = (await readState(bundle.folder.dir)).seenRound ?? 0;
  const last = Math.max(...reviews.map((r) => r.round));
  if (last > seen) await updateState(bundle.folder.dir, { seenRound: last });
};

/** Pauses, in seconds, before trying again after the server could not be reached during a wait; the last repeats. */
const RETRY_PAUSES = [1, 2, 5, 15, 30] as const;

/** Allowance on top of a long poll's own time before its answer counts as lost. */
const POLL_GRACE_MS = 30_000;

/**
 * A failure a long wait rides out: the server unreachable or slow to answer, or the proxy in front of it
 * answering while the server restarts (502, 503, 504).
 */
const isPassing = (error: unknown): boolean =>
  error instanceof Unreachable ||
  (error instanceof ServerError && [502, 503, 504].includes(error.status)) ||
  (error instanceof Error && error.name === 'TimeoutError');

const pause = (seconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/**
 * `comments --wait [<seconds>]` (D10): the reviews since the last one this folder saw; if there are none,
 * long-polls in steps of at most 120 s until one arrives or the time is up. A server that cannot be reached for a
 * while (a restart, the network) is tried again until the time is up, so a wait of hours survives it.
 */
const waitForReviews = async (
  ctx: Context,
  client: Client,
  bundle: FeedbackBundle,
  seconds: number,
  json: boolean,
): Promise<void> => {
  const seen =
    bundle.folder === undefined
      ? 0
      : ((await readState(bundle.folder.dir)).seenRound ?? 0);
  const deadline = Date.now() + seconds * 1000;
  const secondsLeft = (): number => Math.ceil((deadline - Date.now()) / 1000);
  let wait = 0;
  let failures = 0;
  for (;;) {
    try {
      const answer = await client.call('GET', apiPaths.reviews(bundle.id), {
        query: { after: seen, ...(wait > 0 ? { wait } : {}) },
        schema: reviewListSchema,
        allow: [204],
        timeoutMs: wait * 1000 + POLL_GRACE_MS,
      });
      failures = 0;
      const reviews = answer.data?.reviews ?? [];
      if (reviews.length > 0)
        return printReviews(ctx, client, bundle, reviews, json);
    } catch (error) {
      if (!isPassing(error) || secondsLeft() <= 0) throw error;
      const seconds =
        RETRY_PAUSES[Math.min(failures, RETRY_PAUSES.length - 1)] ?? 30;
      failures += 1;
      ctx.err(
        `${error instanceof Error ? error.message : String(error)}; trying again in ${seconds} s`,
      );
      await pause(Math.min(seconds, Math.max(secondsLeft(), 0)));
    }
    const left = secondsLeft();
    if (left <= 0) break;
    wait = Math.min(MAX_WAIT_SECONDS, left);
  }
  ctx.out(json ? JSON.stringify({ reviews: [] }) : 'no feedback yet');
};

/**
 * `changebook comments` (D10): the threads placed into the latest (or given) version, where they sit, after the
 * reviews that matter now (`reviewsToShow`) with their verdict and body.
 */
export const comments = async (
  ctx: Context,
  bundle: FeedbackBundle,
  options: CommentsOptions,
): Promise<void> => {
  const query = threadsQuerySchema.safeParse({
    state: options.state ?? 'open',
    ...(options.version === undefined ? {} : { version: options.version }),
  });
  if (!query.success)
    return fail(EXIT.usage, '--state is one of open, resolved, all');
  const client = await createClient(ctx, options.server);
  if (options.wait !== undefined)
    return waitForReviews(
      ctx,
      client,
      bundle,
      options.wait === true ? DEFAULT_WAIT_SECONDS : options.wait,
      options.json === true,
    );
  const state = query.data.state ?? 'open';
  const threads = await fetchThreads(client, bundle.id, query.data);
  const { reviews, latestPublishedAt } = await fetchReviews(client, bundle.id);
  const shown = reviewsToShow(reviews, latestPublishedAt, threads, state);
  if (options.json === true) {
    ctx.out(
      JSON.stringify(
        { reviews: shown, threads: threads.map(jsonThread) },
        null,
        2,
      ),
    );
    await markSeen(bundle, shown);
    return;
  }
  for (const review of shown) ctx.out(`${reviewText(review)}\n`);
  await markSeen(bundle, shown);
  if (threads.length === 0)
    ctx.out(`no ${state === 'all' ? '' : `${state} `}threads`);
  else await printThreads(ctx, client, bundle.id, threads);
};
