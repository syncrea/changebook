import type { BundleStatus, Review } from '@changebook/format/contract';

import type { LogEntry } from './log.js';

/** What the fold knows of a thread: enough for counts, the status and checks of `addresses`. */
export interface ThreadState {
  readonly id: string;
  readonly state: 'open' | 'resolved';
  /** A draft is private to its session until a review sends it. */
  readonly draft: boolean;
  /** The session a draft belongs to. */
  readonly session?: string;
}

/** A published version as the log tells of it. */
export interface PublishedVersion {
  readonly version: number;
  readonly publishedAt: string;
  readonly addresses: readonly string[];
}

/** The state of a bundle: the fold of its log (add-api D1, D4). */
export interface BundleState {
  /** The versions in the order they were published (1, 2, …). */
  readonly versions: readonly PublishedVersion[];
  readonly status: BundleStatus;
  /** The version an `approve` review was given on; kept when later versions come (D4). */
  readonly approvedVersion?: number;
  readonly threads: ReadonlyMap<string, ThreadState>;
  readonly reviews: readonly Review[];
  /** The first version's time. */
  readonly createdAt?: string;
  /** The last change others can see (drafts do not count). */
  readonly updatedAt?: string;
}

/** The state of a bundle without any entry. */
export const EMPTY_STATE: BundleState = {
  versions: [],
  status: 'draft',
  threads: new Map(),
  reviews: [],
};

/** The number of the latest version, 0 without one. */
export const latestVersion = (state: BundleState): number =>
  state.versions.at(-1)?.version ?? 0;

/** Whether a change takes no new versions (D4: merged and closed refuse publishing). */
export const isClosed = (status: BundleStatus): boolean =>
  status === 'merged' || status === 'closed';

/** The threads others can see that are open. */
export const openThreadCount = (state: BundleState): number =>
  [...state.threads.values()].filter((t) => !t.draft && t.state === 'open')
    .length;

const withThreads = (
  state: BundleState,
  change: (threads: Map<string, ThreadState>) => void,
): ReadonlyMap<string, ThreadState> => {
  const threads = new Map(state.threads);
  change(threads);
  return threads;
};

const setState = (
  threads: Map<string, ThreadState>,
  id: string,
  next: 'open' | 'resolved',
): void => {
  const thread = threads.get(id);
  if (thread !== undefined) threads.set(id, { ...thread, state: next });
};

const statusOfReview = (
  state: BundleState,
  verdict: Review['verdict'],
): BundleStatus =>
  verdict === 'request-changes'
    ? 'changes-requested'
    : verdict === 'approve'
      ? 'approved'
      : state.status;

/** Applies one log entry to a bundle's state: the status transitions of D4 and the threads' states. */
export const applyEntry = (
  state: BundleState,
  entry: LogEntry,
): BundleState => {
  const seen = { ...state, updatedAt: entry.at };
  switch (entry.type) {
    case 'version-published':
      return {
        ...seen,
        versions: [
          ...state.versions,
          {
            version: entry.version,
            publishedAt: entry.at,
            addresses: entry.addresses.map((a) => a.comment),
          },
        ],
        status: entry.status,
        createdAt: state.createdAt ?? entry.at,
        threads: withThreads(state, (threads) => {
          for (const a of entry.addresses)
            setState(threads, a.comment, 'resolved');
        }),
      };
    case 'status':
      return { ...seen, status: entry.status };
    case 'comment':
      return {
        ...(entry.draft ? state : seen),
        threads: withThreads(state, (threads) => {
          threads.set(entry.comment, {
            id: entry.comment,
            state: 'open',
            draft: entry.draft,
            ...(entry.session === undefined ? {} : { session: entry.session }),
          });
        }),
      };
    case 'comment-edited':
      return state;
    case 'draft-deleted':
      return {
        ...state,
        threads: withThreads(state, (threads) => {
          threads.delete(entry.comment);
        }),
      };
    case 'reply':
      return seen;
    case 'resolved':
    case 'reopened':
      return {
        ...seen,
        threads: withThreads(state, (threads) => {
          setState(
            threads,
            entry.comment,
            entry.type === 'resolved' ? 'resolved' : 'open',
          );
        }),
      };
    case 'review':
      return {
        ...seen,
        status: statusOfReview(state, entry.verdict),
        ...(entry.verdict === 'approve'
          ? { approvedVersion: entry.version }
          : {}),
        reviews: [
          ...state.reviews,
          {
            round: entry.round,
            version: entry.version,
            verdict: entry.verdict,
            ...(entry.body === undefined ? {} : { body: entry.body }),
            author: entry.author,
            createdAt: entry.at,
            threads: entry.threads,
          },
        ],
        threads: withThreads(state, (threads) => {
          for (const id of entry.threads) {
            const thread = threads.get(id);
            if (thread !== undefined)
              threads.set(id, { id, state: thread.state, draft: false });
          }
        }),
      };
  }
};

/** The state of a bundle from its whole log. */
export const foldLog = (entries: readonly LogEntry[]): BundleState =>
  entries.reduce(applyEntry, EMPTY_STATE);

/** Why the comments a version addresses cannot be answered (D2 step 3), or `undefined` when they can. */
export const addressProblem = (
  state: BundleState,
  comments: readonly string[],
):
  | {
      readonly code: 'unknown-comment' | 'comment-not-open';
      readonly comment: string;
    }
  | undefined => {
  for (const comment of comments) {
    const thread = state.threads.get(comment);
    if (thread === undefined || thread.draft)
      return { code: 'unknown-comment', comment };
    if (thread.state !== 'open') return { code: 'comment-not-open', comment };
  }
  return undefined;
};
