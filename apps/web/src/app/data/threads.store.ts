import { computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type {
  Result,
  Target,
  TextQuote,
  VersionIndex,
} from '@changebook/format';
import {
  apiPaths,
  reviewSchema,
  threadListSchema,
  threadSchema,
  type Review,
  type ReviewVerdict,
  type Thread,
} from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';

import { ApiEvents } from './events';
import { ApiClient, type RequestFailure } from './request';

interface ThreadsState {
  readonly id: string | null;
  readonly version: number | null;
  /** Every thread placed into the version shown (`state=all`), the session's drafts among them. */
  readonly threads: readonly Thread[];
  readonly loading: boolean;
  readonly error: RequestFailure | null;
  /** Resolved threads keep their pins ("Show resolved", D9). */
  readonly showResolved: boolean;
}

/** What a new comment says and where it sits. */
export interface NewComment {
  /** The canonical reference of the target in the version shown. */
  readonly target: string;
  readonly body: string;
  readonly quote?: TextQuote;
  /** False sends it at once ("Send now"); a draft waits for the review. */
  readonly draft: boolean;
  /** A pick of a decision: the option's id (add-list-items-and-quick-decisions D7); the body is then its note. */
  readonly choice?: string;
}

/** Where a thread sits in the version shown: its placed target, or its own target. */
export const placedTarget = (thread: Thread): string =>
  thread.placement.target ?? thread.anchor.target;

const DECISION_RANK = { draft: 0, open: 1, resolved: 2 } as const;

/**
 * The decision thread that answers `target` in the version shown (D8, D11): a thread with a choice placed there
 * `same` or `moved` (a `changed` one asked other options). The session's draft first, then an open, then a
 * resolved one; the newest of each.
 */
export const decisionOn = (
  threads: readonly Thread[],
  target: string,
): Thread | undefined =>
  threads
    .filter(
      (t) =>
        t.choice !== undefined &&
        placedTarget(t) === target &&
        (t.placement.result === 'same' || t.placement.result === 'moved'),
    )
    .sort(
      (a, b) =>
        DECISION_RANK[a.draft ? 'draft' : a.state] -
          DECISION_RANK[b.draft ? 'draft' : b.state] ||
        b.createdAt.localeCompare(a.createdAt),
    )[0];

/**
 * The open decisions of a version (D11): its targets with options that no decision thread answers in it (a draft of
 * this session counts as an answer), in the index's order.
 */
export const openDecisions = (
  index: VersionIndex | null | undefined,
  threads: readonly Thread[],
): readonly Target[] =>
  (index?.targets ?? []).filter(
    (target) =>
      target.options !== undefined &&
      target.options.length > 0 &&
      decisionOn(threads, target.ref) === undefined,
  );

/** "1 open decision", "2 open decisions". */
export const openDecisionsText = (n: number): string =>
  n === 1 ? '1 open decision' : `${n} open decisions`;

/**
 * The threads of the change at the version shown (`GET /api/bundles/:id/comments?version=&state=all`). Provided
 * by the change page; refetched on `thread-changed` and `review-submitted` (D11). The writing side (D9): new
 * comments and drafts, edits and deletes of drafts, replies, resolving and reopening, and sending the drafts as a
 * review. Each answers a `Result`; the store takes the server's thread on success.
 */
export const ThreadsStore = signalStore(
  withState<ThreadsState>({
    id: null,
    version: null,
    threads: [],
    loading: true,
    error: null,
    showResolved: false,
  }),
  withComputed((store) => ({
    /** Open threads that were sent (not drafts). */
    open: computed(() =>
      store.threads().filter((t) => t.state === 'open' && !t.draft),
    ),
    /** The session's drafts: the feedback not sent yet. */
    drafts: computed(() => store.threads().filter((t) => t.draft)),
    /** The threads by the target they sit on in this version. */
    byTarget: computed(() => {
      const map = new Map<string, Thread[]>();
      for (const thread of store.threads()) {
        const target = placedTarget(thread);
        map.set(target, [...(map.get(target) ?? []), thread]);
      }
      return map as ReadonlyMap<string, readonly Thread[]>;
    }),
    /**
     * The threads that show at their place in this version: not outdated (those only in the Feedback list), and
     * resolved ones only with "Show resolved".
     */
    placed: computed(() =>
      store
        .threads()
        .filter(
          (t) =>
            t.placement.result !== 'outdated' &&
            (t.state === 'open' || store.showResolved()),
        ),
    ),
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Loads the threads of change `id` placed into version `version`. */
    async load(id: string, version: number): Promise<void> {
      if (store.id() === id && store.version() === version) return;
      patchState(store, { id, version, threads: [], loading: true });
      await this.refresh();
    },

    /** Fetches the threads again. */
    async refresh(): Promise<void> {
      const id = store.id();
      const version = store.version();
      if (id === null || version === null) return;
      const answer = await api.get(apiPaths.comments(id), threadListSchema, {
        version,
        state: 'all',
      });
      if (store.id() !== id || store.version() !== version) return;
      patchState(
        store,
        answer.ok
          ? { threads: answer.value.threads, loading: false, error: null }
          : { loading: false, error: answer.error },
      );
    },
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    setShowResolved(showResolved: boolean): void {
      patchState(store, { showResolved });
    },

    /** Adds a comment on the version shown: a draft (kept on the server, D9) or, with `draft: false`, sent. */
    async create(comment: NewComment): Promise<Result<Thread, RequestFailure>> {
      const id = store.id() ?? '';
      const answer = await api.send(
        'POST',
        apiPaths.comments(id),
        threadSchema,
        {
          version: store.version(),
          target: comment.target,
          ...(comment.choice !== undefined && comment.body.trim() === ''
            ? {}
            : { body: comment.body }),
          draft: comment.draft,
          ...(comment.quote === undefined ? {} : { quote: comment.quote }),
          ...(comment.choice === undefined
            ? {}
            : { choice: { option: comment.choice } }),
        },
      );
      if (answer.ok && store.id() === id) {
        // The server places its answer into the latest version; here it sits where it was made.
        const made: Thread = {
          ...answer.value,
          placement: {
            version: answer.value.anchor.version,
            result: 'same',
            target: answer.value.anchor.target,
          },
        };
        patchState(store, {
          threads: [...store.threads().filter((t) => t.id !== made.id), made],
        });
      }
      return answer;
    },

    /** Changes the text of an own draft. */
    edit(
      thread: string,
      body: string,
    ): Promise<Result<Thread, RequestFailure>> {
      return this._change(apiPaths.comment(store.id() ?? '', thread), 'PATCH', {
        body,
      });
    },

    /** Deletes an own draft. */
    async remove(thread: string): Promise<Result<void, RequestFailure>> {
      const answer = await api.act(
        'DELETE',
        apiPaths.comment(store.id() ?? '', thread),
      );
      if (answer.ok)
        patchState(store, {
          threads: store.threads().filter((t) => t.id !== thread),
        });
      return answer;
    },

    /** Replies in a thread. */
    reply(
      thread: string,
      body: string,
    ): Promise<Result<Thread, RequestFailure>> {
      return this._change(apiPaths.replies(store.id() ?? '', thread), 'POST', {
        body,
      });
    },

    /** Resolves a thread, with a closing reply if one is given. */
    resolve(
      thread: string,
      reply?: string,
    ): Promise<Result<Thread, RequestFailure>> {
      return this._change(
        apiPaths.resolve(store.id() ?? '', thread),
        'POST',
        reply === undefined || reply.trim() === '' ? {} : { reply },
      );
    },

    /** Reopens a resolved thread. */
    reopen(thread: string): Promise<Result<Thread, RequestFailure>> {
      return this._change(
        apiPaths.reopen(store.id() ?? '', thread),
        'POST',
        {},
      );
    },

    /** Sends the drafts as one review with a verdict and an overall text (D9), then fetches the threads again. */
    async sendReview(
      verdict: ReviewVerdict,
      body?: string,
    ): Promise<Result<Review, RequestFailure>> {
      const answer = await api.send(
        'POST',
        apiPaths.reviews(store.id() ?? ''),
        reviewSchema,
        {
          version: store.version(),
          verdict,
          ...(body === undefined || body.trim() === '' ? {} : { body }),
        },
      );
      if (answer.ok) await store.refresh();
      return answer;
    },

    /** A change to one thread whose answer is the thread; the store takes it in place. */
    async _change(
      path: string,
      method: 'POST' | 'PATCH',
      body: unknown,
    ): Promise<Result<Thread, RequestFailure>> {
      const answer = await api.send(method, path, threadSchema, body);
      if (answer.ok) {
        const placed = store
          .threads()
          .find((t) => t.id === answer.value.id)?.placement;
        const next = {
          ...answer.value,
          placement: placed ?? answer.value.placement,
        };
        patchState(store, {
          threads: store.threads().map((t) => (t.id === next.id ? next : t)),
        });
      }
      return answer;
    },
  })),
  // Quick decisions (add-list-items-and-quick-decisions D7, D8): a pick is a comment with a choice.
  withMethods((store) => ({
    /** Changes the pick of an own draft decision (D7). */
    choose(
      thread: string,
      option: string,
    ): Promise<Result<Thread, RequestFailure>> {
      return store._change(
        apiPaths.comment(store.id() ?? '', thread),
        'PATCH',
        {
          choice: { option },
        },
      );
    },

    /**
     * Picks `option` of the decision at `target` (D8): a new draft, a change of the session's draft, or, when that
     * draft already picked it, its withdrawal (answers `withdrawn` with the draft that went).
     */
    async decide(
      target: string,
      option: string,
    ): Promise<
      Result<
        | { readonly kind: 'picked'; readonly thread: Thread }
        | { readonly kind: 'withdrawn'; readonly thread: Thread },
        RequestFailure
      >
    > {
      const own = store
        .threads()
        .find(
          (t) =>
            t.draft && t.choice !== undefined && placedTarget(t) === target,
        );
      if (own?.choice?.option === option) {
        const gone = await store.remove(own.id);
        return gone.ok
          ? { ok: true, value: { kind: 'withdrawn', thread: own } }
          : gone;
      }
      const answer =
        own === undefined
          ? await store.create({
              target,
              body: '',
              draft: true,
              choice: option,
            })
          : await this.choose(own.id, option);
      return answer.ok
        ? { ok: true, value: { kind: 'picked', thread: answer.value } }
        : answer;
    },
  })),
  withHooks({
    onInit(store, events = inject(ApiEvents)) {
      events
        .on(['thread-changed', 'review-submitted'])
        .pipe(takeUntilDestroyed())
        .subscribe((event) => {
          if (event === undefined || event.id === store.id())
            void store.refresh();
        });
    },
  }),
);
