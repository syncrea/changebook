import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  apiPaths,
  bundleListSchema,
  type BundleSummary,
} from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';

import { sortChanges, type ListFilters } from './change-list';
import { ApiEvents } from './events';
import { ApiClient } from './request';

interface ChangeListState {
  readonly filters: ListFilters;
  readonly changes: readonly BundleSummary[];
  /** True until the first answer for the current filters. */
  readonly loading: boolean;
  readonly error: string | null;
}

/**
 * The list of changes (add-web 2.2): loaded for the filters of the URL, sorted open first and newest first,
 * refetched when the server announces a new change, a version, a status change or a deletion, and after the
 * stream reconnects (D11). Provided by the list page.
 */
export const ChangeListStore = signalStore(
  withState<ChangeListState>({
    filters: { status: 'open', repo: '', q: '' },
    changes: [],
    loading: true,
    error: null,
  }),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Loads the list for these filters (the URL's). */
    async load(filters: ListFilters): Promise<void> {
      patchState(store, { filters, loading: true });
      await this.refresh();
    },

    /** Fetches the list again for the current filters. */
    async refresh(): Promise<void> {
      const filters = store.filters();
      const answer = await api.get(apiPaths.bundles, bundleListSchema, {
        status: filters.status,
        repo: filters.repo,
        q: filters.q,
      });
      if (store.filters() !== filters) return; // a newer load is under way
      patchState(
        store,
        answer.ok
          ? {
              changes: sortChanges(answer.value.bundles),
              loading: false,
              error: null,
            }
          : { loading: false, error: answer.error.message },
      );
    },
  })),
  withHooks({
    onInit(store, events = inject(ApiEvents)) {
      events
        .on([
          'bundle-created',
          'bundle-deleted',
          'version-published',
          'status-changed',
          'thread-changed',
          'review-submitted',
        ])
        .pipe(takeUntilDestroyed())
        .subscribe(() => void store.refresh());
    },
  }),
);
