import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';

import type { CreateReviewBody, Review } from '@changebook/format/contract';

import { apiError as refuse } from '../../lib/api-error.js';
import type { Caller } from '../auth/caller.js';
import { BUNDLE_STORE, type BundleStore } from '../bundles/store.js';
import { indexOr404, recordOr404 } from '../comments/bundle-access.js';
import { foldFeedback } from '../comments/threads.js';
import { EVENT_HUB, type EventHub } from '../events/event-hub.js';

/** The review rounds after `after`. */
export const reviewsAfter = (
  reviews: readonly Review[],
  after: number,
): Review[] => reviews.filter((r) => r.round > after);

/**
 * Review rounds (add-api D6): a session's drafts on a bundle go out together with a verdict; agents wait for the
 * next round with a long-poll.
 */
@Injectable()
export class ReviewsService implements OnModuleDestroy {
  readonly #waits = new Set<() => void>();

  constructor(
    @Inject(BUNDLE_STORE) private readonly store: BundleStore,
    @Inject(EVENT_HUB) private readonly hub: EventHub,
  ) {}

  /** Sends the caller's drafts on the bundle as the next round. Only a session (the owner) sends reviews. */
  send(
    bundleId: string,
    caller: Caller,
    body: CreateReviewBody,
  ): Promise<Review> {
    if (caller.kind !== 'session')
      throw refuse(403, 'owner-only', 'only the owner sends reviews');
    return this.store.transact(bundleId, async (tx) => {
      const before = recordOr404(this.store, bundleId).state.status;
      await indexOr404(this.store, bundleId, body.version);
      const feedback = foldFeedback(tx.record()?.entries ?? []);
      const threads = [...feedback.threads.values()]
        .filter((t) => t.draft && t.session === caller.credentialId)
        .map((t) => t.id);
      const round = feedback.reviews.length + 1;
      const written = await tx.append({
        type: 'review',
        session: caller.credentialId,
        author: caller.author,
        round,
        version: body.version,
        verdict: body.verdict,
        ...(body.body === undefined ? {} : { body: body.body }),
        threads,
      });
      const after = tx.record()?.state.status ?? before;
      for (const threadId of threads)
        this.hub.emit({ type: 'thread-changed', id: bundleId, threadId });
      if (after !== before)
        this.hub.emit({ type: 'status-changed', id: bundleId, status: after });
      this.hub.emit({ type: 'review-submitted', id: bundleId, round });
      return {
        round,
        version: body.version,
        verdict: body.verdict,
        ...(body.body === undefined ? {} : { body: body.body }),
        author: caller.author,
        createdAt: written.at,
        threads,
      };
    });
  }

  /**
   * The rounds after `after`. With `waitSeconds` and none there yet, waits until one is sent (answering it), the
   * time is up, the caller goes away (`gone`) or the server stops; undefined then (204).
   */
  async list(
    bundleId: string,
    after: number,
    waitSeconds: number,
    gone: (stop: () => void) => void,
  ): Promise<Review[] | undefined> {
    let wake = (): void => undefined;
    const woken = new Promise<void>((resolve) => {
      wake = resolve;
    });
    const stopListening = this.hub.on((event) => {
      if (event.type === 'review-submitted' && event.id === bundleId) wake();
    });
    try {
      const now = reviewsAfter(this.#reviews(bundleId), after);
      if (now.length > 0 || waitSeconds === 0) return now;
      const timer = setTimeout(wake, waitSeconds * 1000);
      this.#waits.add(wake);
      gone(wake);
      await woken;
      clearTimeout(timer);
      this.#waits.delete(wake);
      const later = reviewsAfter(this.#reviews(bundleId), after);
      return later.length > 0 ? later : undefined;
    } finally {
      stopListening();
    }
  }

  /** Ends every wait, so the server can close. */
  onModuleDestroy(): void {
    for (const wake of [...this.#waits]) wake();
  }

  #reviews(bundleId: string): readonly Review[] {
    return recordOr404(this.store, bundleId).state.reviews;
  }
}
