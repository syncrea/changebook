import { computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  apiPaths,
  versionAnswerSchema,
  type VersionAnswer,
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

interface VersionState {
  readonly id: string | null;
  /** The version shown. */
  readonly number: number | null;
  /** `bundle.json`, the format's index and the server's meta of that version. */
  readonly answer: VersionAnswer | null;
  readonly loading: boolean;
  readonly error: RequestFailure | null;
}

/**
 * The version on screen (`GET /api/bundles/:id/versions/:n`) with its index: the walkthrough's steps and blocks,
 * the parsed patch, the OpenSpec documents, every target, every reference and the back-links. Everything a tab
 * or the context pane shows comes from {@link VersionStore.index}. Provided by the change page.
 */
export const VersionStore = signalStore(
  withState<VersionState>({
    id: null,
    number: null,
    answer: null,
    loading: true,
    error: null,
  }),
  withComputed((store) => ({
    index: computed(() => store.answer()?.index ?? null),
    bundle: computed(() => store.answer()?.bundle ?? null),
    meta: computed(() => store.answer()?.meta ?? null),
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Shows version `n` of change `id`. */
    async open(id: string, n: number): Promise<void> {
      if (store.id() === id && store.number() === n && store.error() === null)
        return;
      patchState(store, { id, number: n, loading: true, error: null });
      await this.refresh();
    },

    /** Fetches the version again (a new index after a server update, a reconnect). */
    async refresh(): Promise<void> {
      const id = store.id();
      const n = store.number();
      if (id === null || n === null) return;
      const answer = await api.get(
        apiPaths.version(id, n),
        versionAnswerSchema,
      );
      if (store.id() !== id || store.number() !== n) return;
      patchState(
        store,
        answer.ok
          ? { answer: answer.value, loading: false, error: null }
          : { loading: false, error: answer.error },
      );
    },
  })),
  withHooks({
    onInit(store, events = inject(ApiEvents)) {
      // A published version never changes; only a reconnect (the server may have restarted) refetches it.
      events
        .on([])
        .pipe(takeUntilDestroyed())
        .subscribe(() => void store.refresh());
    },
  }),
);
