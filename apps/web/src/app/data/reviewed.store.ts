import { computed, inject } from '@angular/core';
import { stepsSince, type VersionIndex } from '@changebook/format';
import {
  apiPaths,
  versionAnswerSchema,
  type Review,
} from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

import { ApiClient } from './request';
import { VersionStore } from './version.store';

/** The last version before `shown` that was reviewed, or null: what the reader of `shown` already knows. */
export const lastReviewedBefore = (
  reviews: readonly Pick<Review, 'version'>[],
  shown: number,
): number | null => {
  const versions = reviews.map((r) => r.version).filter((v) => v < shown);
  return versions.length === 0 ? null : Math.max(...versions);
};

interface ReviewedState {
  readonly id: string | null;
  readonly number: number | null;
  readonly index: VersionIndex | null;
}

/**
 * The version the owner reviewed last before the one on screen, and what each step of the walkthrough shows that is
 * new since then. It only helps to read: when it cannot be loaded, nothing is marked. Provided by the walkthrough tab.
 */
export const ReviewedStore = signalStore(
  withState<ReviewedState>({ id: null, number: null, index: null }),
  withComputed((store, version = inject(VersionStore)) => ({
    since: computed(() => {
      const before = store.index();
      const shown = version.index();
      const number = store.number();
      return before === null ||
        shown === null ||
        number === null ||
        version.id() !== store.id() ||
        number >= (shown.bundle?.version ?? 0)
        ? null
        : { version: number, ...stepsSince(before, shown) };
    }),
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Loads version `n` of change `id`, or nothing without one. */
    async open(id: string | null, n: number | null): Promise<void> {
      if (store.id() === id && store.number() === n) return;
      patchState(store, { id, number: n, index: null });
      if (id === null || n === null) return;
      const answer = await api.get(
        apiPaths.version(id, n),
        versionAnswerSchema,
      );
      if (answer.ok && store.id() === id && store.number() === n)
        patchState(store, { index: answer.value.index });
    },
  })),
);
