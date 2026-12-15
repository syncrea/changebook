import type { Anchor } from '@changebook/format';
import type {
  Author,
  Choice,
  Reply,
  Review,
  Thread,
} from '@changebook/format/contract';

import type { LogEntry } from '../bundles/log.js';

/** A thread as the log makes it, before it is placed into a version. */
export interface ThreadRecord {
  readonly id: string;
  readonly anchor: Anchor;
  readonly author: Author;
  readonly body: string;
  readonly createdAt: string;
  readonly draft: boolean;
  /** The session a draft belongs to. */
  readonly session?: string;
  readonly state: 'open' | 'resolved';
  readonly resolvedIn?: number;
  readonly review?: number;
  readonly replies: readonly Reply[];
  /** A decision's pick; the anchor's `options` are what it chose from. */
  readonly choice?: Choice;
}

/** The comments and reviews of a bundle: the fold of its log. */
export interface Feedback {
  /** By id, in the order they were made. */
  readonly threads: ReadonlyMap<string, ThreadRecord>;
  readonly reviews: readonly Review[];
}

const without = <T extends object, K extends keyof T>(
  value: T,
  key: K,
): Omit<T, K> => {
  const { [key]: _, ...rest } = value;
  return rest;
};

type Threads = Map<string, ThreadRecord>;

const update = (
  threads: Threads,
  id: string,
  change: (thread: ThreadRecord) => ThreadRecord,
): void => {
  const thread = threads.get(id);
  if (thread !== undefined) threads.set(id, change(thread));
};

const answer = (
  thread: ThreadRecord,
  reply: Reply,
  resolvedIn?: number,
): ThreadRecord => {
  const replies = [...thread.replies, reply];
  if (reply.kind === 'reply') return { ...thread, replies };
  if (reply.kind === 'reopened')
    return { ...without(thread, 'resolvedIn'), state: 'open', replies };
  return {
    ...without(thread, 'resolvedIn'),
    state: 'resolved',
    replies,
    ...(resolvedIn === undefined ? {} : { resolvedIn }),
  };
};

const foldLine = (
  threads: Threads,
  reviews: Review[],
  line: LogEntry,
): void => {
  switch (line.type) {
    case 'comment':
      threads.set(line.comment, {
        id: line.comment,
        anchor: line.anchor,
        author: line.author,
        body: line.body,
        createdAt: line.at,
        draft: line.draft,
        ...(line.draft && line.session !== undefined
          ? { session: line.session }
          : {}),
        state: 'open',
        replies: [],
        ...(line.choice === undefined ? {} : { choice: line.choice }),
      });
      return;
    case 'comment-edited':
      update(threads, line.comment, (t) => ({
        ...t,
        ...(line.body === undefined ? {} : { body: line.body }),
        ...(line.choice === undefined ? {} : { choice: line.choice }),
      }));
      return;
    case 'draft-deleted':
      threads.delete(line.comment);
      return;
    case 'reply':
    case 'resolved':
    case 'reopened':
      update(threads, line.comment, (t) =>
        answer(t, {
          id: line.type === 'reply' ? line.reply : (line.reply ?? line.id),
          author: line.author,
          body: line.body ?? '',
          createdAt: line.at,
          kind: line.type,
        }),
      );
      return;
    case 'review':
      for (const id of line.threads)
        update(threads, id, (t) => ({
          ...without(t, 'session'),
          draft: false,
          review: line.round,
        }));
      reviews.push({
        round: line.round,
        version: line.version,
        verdict: line.verdict,
        ...(line.body === undefined ? {} : { body: line.body }),
        author: line.author,
        createdAt: line.at,
        threads: [...line.threads],
      });
      return;
    case 'version-published':
      for (const address of line.addresses)
        update(threads, address.comment, (t) =>
          answer(
            t,
            {
              id: address.reply,
              author: line.author,
              body: address.body,
              createdAt: line.at,
              kind: 'resolved',
              version: line.version,
            },
            line.version,
          ),
        );
      return;
    case 'status':
      return;
  }
};

/** Folds a bundle's log into its threads and review rounds. */
export const foldFeedback = (lines: readonly LogEntry[]): Feedback => {
  const threads: Threads = new Map();
  const reviews: Review[] = [];
  for (const line of lines) foldLine(threads, reviews, line);
  return { threads, reviews };
};

/** True when a caller (its credential id) may see a thread: published ones everyone, a draft only its session. */
export const visibleTo = (
  thread: ThreadRecord,
  credentialId: string,
): boolean => !thread.draft || thread.session === credentialId;

/** A thread as the API answers it: placed into `version`, without the session of a draft. */
export const threadAnswer = (
  thread: ThreadRecord,
  version: number,
  placed: {
    readonly result: Thread['placement']['result'];
    readonly target?: string;
  },
): Thread => ({
  ...without(thread, 'session'),
  replies: [...thread.replies],
  placement: {
    version,
    result: placed.result,
    ...(placed.target === undefined ? {} : { target: placed.target }),
  },
});
