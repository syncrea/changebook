import { Inject, Injectable } from '@nestjs/common';

import {
  anchorPartsOf,
  FILE_TARGET_KINDS,
  locateReference,
  NO_PARTS,
  type Option,
} from '@changebook/format';
import type {
  Choice,
  ChoiceInput,
  CreateCommentBody,
  EditCommentBody,
  Thread,
  ThreadsQuery,
} from '@changebook/format/contract';

import { apiError as refuse } from '../../lib/api-error.js';
import type { Caller } from '../auth/caller.js';
import { randomId } from '../auth/credentials.js';
import { latestVersion } from '../bundles/fold.js';
import {
  BUNDLE_STORE,
  replyId,
  type BundleStore,
  type NewLogEntry,
} from '../bundles/store.js';
import { EVENT_SINK, type EventSink } from '../../lib/event-sink.js';
import { indexOr404, partsOr404, recordOr404 } from './bundle-access.js';
import { createPlacer } from './placement.js';
import {
  foldFeedback,
  threadAnswer,
  visibleTo,
  type ThreadRecord,
} from './threads.js';

/** A new comment's id: `c_` and 10 random letters and digits (`^c_[a-z0-9]{6,32}$`). */
export const newCommentId = (): string => randomId('c_', 10);

/**
 * The choice a pick names among a target's options, with the words from the index (add-list-items-and-quick-decisions
 * D7): 422 `no-options` for a target without options, `unknown-option` (with the ids there are) for another id.
 */
export const choiceAmong = (
  options: readonly Option[] | undefined,
  input: ChoiceInput,
): Choice => {
  if (options === undefined || options.length === 0)
    throw refuse(422, 'no-options', 'the target offers no options to pick');
  const option = options.find((o) => o.id === input.option);
  if (option === undefined)
    throw refuse(
      422,
      'unknown-option',
      `the target has no option '${input.option}'`,
      { options: options.map((o) => o.id) },
    );
  return { option: option.id, label: option.label };
};

/** Only a person picks an answer (D7): agents ask, people decide. */
const refuseAgentChoice = (caller: Caller): void => {
  if (caller.kind !== 'session')
    throw refuse(
      422,
      'choice-from-agent',
      'only a person picks an answer; an agent asks with options',
    );
};

/** What a caller does to a published thread. */
export type ThreadAction = 'reply' | 'resolved' | 'reopened';

/**
 * Threads of a bundle (add-api D6): made with the server's own snapshot, drafts per session, edits and deletes of
 * own drafts, replies, resolutions, reopenings, and their placement into the version looked at.
 */
@Injectable()
export class CommentsService {
  readonly #placer = createPlacer();

  constructor(
    @Inject(BUNDLE_STORE) private readonly store: BundleStore,
    @Inject(EVENT_SINK) private readonly events: EventSink,
  ) {}

  /** The threads the caller may see, made on `version` (default the latest) or before, placed into it. */
  async list(
    bundleId: string,
    caller: Caller,
    query: ThreadsQuery,
  ): Promise<Thread[]> {
    const record = recordOr404(this.store, bundleId);
    const version = query.version ?? latestVersion(record.state);
    await indexOr404(this.store, bundleId, version);
    const wanted = query.state ?? 'all';
    const threads = [...foldFeedback(record.entries).threads.values()].filter(
      (t) =>
        visibleTo(t, caller.credentialId) &&
        t.anchor.version <= version &&
        (wanted === 'all' || t.state === wanted),
    );
    return Promise.all(threads.map((t) => this.#placed(bundleId, t, version)));
  }

  /**
   * Makes a comment: a draft for a session unless `draft: false`, published at once for an agent. With a choice it
   * is a pick of a decision: its options and the choice's words come from the version's index, one per target.
   */
  create(
    bundleId: string,
    caller: Caller,
    body: CreateCommentBody,
  ): Promise<Thread> {
    return this.store.transact(bundleId, async (tx) => {
      recordOr404(this.store, bundleId);
      const index = await indexOr404(this.store, bundleId, body.version);
      const located = locateReference(index, body.target);
      if (!located.ok)
        throw refuse(
          422,
          located.error.code === 'not-loaded'
            ? 'unresolved-reference'
            : located.error.code,
          located.error.reason,
          { suggestions: located.error.suggestions ?? [] },
        );
      const target = located.value.ref;
      // The snapshot of a file target reads that one file (lean-version-index D2).
      const path = located.value.path;
      const files =
        path !== undefined && FILE_TARGET_KINDS.includes(located.value.kind)
          ? await partsOr404(this.store, bundleId, body.version, [path])
          : NO_PARTS;
      const parts = anchorPartsOf(
        { ...index, parts: files },
        target,
        body.quote,
      );
      if (!parts.ok) {
        if (parts.error.code === 'not-loaded')
          throw new Error(`${target}: ${parts.error.reason}`);
        throw refuse(422, parts.error.code, parts.error.reason);
      }
      let choice: Choice | undefined;
      if (body.choice !== undefined) {
        refuseAgentChoice(caller);
        choice = choiceAmong(parts.value.options, body.choice);
        await this.#refuseSecondPick(bundleId, caller, target, body.version);
      }
      const draft = caller.kind === 'session' && body.draft !== false;
      const id = newCommentId();
      await tx.append({
        type: 'comment',
        comment: id,
        author: caller.author,
        anchor: {
          version: body.version,
          target,
          ...(body.quote === undefined ? {} : { quote: body.quote }),
          snapshot: parts.value.snapshot,
          ...(choice === undefined ? {} : { options: parts.value.options }),
        },
        body: body.body ?? '',
        draft,
        ...(draft ? { session: caller.credentialId } : {}),
        ...(choice === undefined ? {} : { choice }),
      });
      if (!draft)
        this.events.emit({
          type: 'thread-changed',
          id: bundleId,
          threadId: id,
        });
      return this.#answer(bundleId, caller, id);
    });
  }

  /** Changes the text, the choice, or both of the caller's own draft; a choice among the options it was made with. */
  edit(
    bundleId: string,
    caller: Caller,
    id: string,
    body: EditCommentBody,
  ): Promise<Thread> {
    return this.store.transact(bundleId, async (tx) => {
      const thread = this.#ownDraft(bundleId, caller, id);
      let choice: Choice | undefined;
      if (body.choice !== undefined) {
        refuseAgentChoice(caller);
        choice = choiceAmong(thread.anchor.options, body.choice);
      }
      await tx.append({
        type: 'comment-edited',
        comment: id,
        author: caller.author,
        ...(body.body === undefined ? {} : { body: body.body }),
        ...(choice === undefined ? {} : { choice }),
      });
      return this.#answer(bundleId, caller, id);
    });
  }

  /** Deletes the caller's own draft. */
  deleteDraft(bundleId: string, caller: Caller, id: string): Promise<void> {
    return this.store.transact(bundleId, async (tx) => {
      this.#ownDraft(bundleId, caller, id);
      await tx.append({
        type: 'draft-deleted',
        comment: id,
        author: caller.author,
      });
    });
  }

  /** Replies to, resolves or reopens a published thread (the latter two optionally with a text). */
  act(
    bundleId: string,
    caller: Caller,
    id: string,
    action: ThreadAction,
    body: string,
  ): Promise<Thread> {
    return this.store.transact(bundleId, async (tx) => {
      const thread = this.#visible(bundleId, caller, id);
      if (thread.draft)
        throw refuse(
          409,
          'comment-is-draft',
          'a draft is answered once it is sent',
        );
      if (action === 'resolved' && thread.state !== 'open')
        throw refuse(409, 'comment-not-open', 'the thread is resolved already');
      if (action === 'reopened' && thread.state !== 'resolved')
        throw refuse(409, 'comment-not-resolved', 'the thread is open already');
      const entry: NewLogEntry =
        action === 'reply'
          ? {
              type: 'reply',
              comment: id,
              reply: replyId(),
              author: caller.author,
              body,
            }
          : {
              type: action,
              comment: id,
              reply: replyId(),
              author: caller.author,
              body,
            };
      await tx.append(entry);
      this.events.emit({ type: 'thread-changed', id: bundleId, threadId: id });
      return this.#answer(bundleId, caller, id);
    });
  }

  /**
   * 409 `decision-exists` (with the thread's id) while the caller has a draft decision on `target`, or an open
   * decision thread is placed on it (`same` or `moved`) in `version`; a resolved one allows a new pick.
   */
  async #refuseSecondPick(
    bundleId: string,
    caller: Caller,
    target: string,
    version: number,
  ): Promise<void> {
    const record = recordOr404(this.store, bundleId);
    for (const thread of foldFeedback(record.entries).threads.values()) {
      if (thread.choice === undefined || thread.anchor.version > version)
        continue;
      if (thread.state !== 'open') continue;
      if (thread.draft && thread.session !== caller.credentialId) continue;
      const placed = await this.#placed(bundleId, thread, version);
      if (
        (placed.placement.result === 'same' ||
          placed.placement.result === 'moved') &&
        placed.placement.target === target
      )
        throw refuse(
          409,
          'decision-exists',
          'the target has a pick already: change that draft, or resolve the thread to ask again',
          { thread: thread.id },
        );
    }
  }

  /** A thread the caller may see, or a 404 (another session's draft is not there for the caller). */
  #visible(bundleId: string, caller: Caller, id: string): ThreadRecord {
    const record = recordOr404(this.store, bundleId);
    const thread = foldFeedback(record.entries).threads.get(id);
    if (thread === undefined || !visibleTo(thread, caller.credentialId))
      throw refuse(404, 'not-found', 'no such comment');
    return thread;
  }

  #ownDraft(bundleId: string, caller: Caller, id: string): ThreadRecord {
    const thread = this.#visible(bundleId, caller, id);
    if (!thread.draft)
      throw refuse(
        409,
        'not-a-draft',
        'only a draft can be changed or deleted',
      );
    return thread;
  }

  /** The thread after a change, placed into the latest version. */
  async #answer(bundleId: string, caller: Caller, id: string): Promise<Thread> {
    const thread = this.#visible(bundleId, caller, id);
    const record = recordOr404(this.store, bundleId);
    return this.#placed(bundleId, thread, latestVersion(record.state));
  }

  async #placed(
    bundleId: string,
    thread: ThreadRecord,
    version: number,
  ): Promise<Thread> {
    const placed = await this.#placer.place(
      `${bundleId}\u0000${thread.id}`,
      thread.anchor,
      version,
      {
        index: (v) => indexOr404(this.store, bundleId, v),
        parts: (v, paths) => partsOr404(this.store, bundleId, v, paths),
      },
    );
    return threadAnswer(thread, version, placed);
  }
}
