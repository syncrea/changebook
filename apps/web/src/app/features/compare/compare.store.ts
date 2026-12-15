import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Comparison } from '@changebook/format';
import { apiPaths, comparisonSchema } from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';

import { ApiEvents } from '../../data/events';
import { ApiClient, type RequestFailure } from '../../data/request';

interface CompareState {
  readonly id: string | null;
  readonly from: number | null;
  readonly to: number | null;
  readonly comparison: Comparison | null;
  readonly loading: boolean;
  readonly error: RequestFailure | null;
}

/**
 * What changed from version `from` to `to` (`GET /api/bundles/:id/compare?from=&to=`, the format's
 * `compareVersions`, add-web D10). Provided by the compare page. Published versions never change, so only a
 * reconnect refetches it.
 */
export const CompareStore = signalStore(
  withState<CompareState>({
    id: null,
    from: null,
    to: null,
    comparison: null,
    loading: true,
    error: null,
  }),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Compares versions `from` and `to` of change `id`. */
    async open(id: string, from: number, to: number): Promise<void> {
      if (
        store.id() === id &&
        store.from() === from &&
        store.to() === to &&
        store.error() === null
      )
        return;
      patchState(store, {
        id,
        from,
        to,
        comparison: null,
        loading: true,
        error: null,
      });
      await this.refresh();
    },

    /** Fetches the comparison again. */
    async refresh(): Promise<void> {
      const id = store.id();
      const from = store.from();
      const to = store.to();
      if (id === null || from === null || to === null) return;
      const answer = await api.get(apiPaths.compare(id), comparisonSchema, {
        from,
        to,
      });
      if (store.id() !== id || store.from() !== from || store.to() !== to)
        return;
      patchState(
        store,
        answer.ok
          ? { comparison: answer.value, loading: false, error: null }
          : { loading: false, error: answer.error },
      );
    },
  })),
  withHooks({
    onInit(store, events = inject(ApiEvents)) {
      events
        .on([])
        .pipe(takeUntilDestroyed())
        .subscribe(() => void store.refresh());
    },
  }),
);
