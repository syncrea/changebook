import { computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Result } from '@changebook/format';
import {
  apiPaths,
  bundleDetailSchema,
  type BundleDetail,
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

interface ChangeState {
  readonly id: string | null;
  readonly detail: BundleDetail | null;
  readonly loading: boolean;
  readonly error: RequestFailure | null;
  /** The server announced that this change was deleted (in this or another tab, D13). */
  readonly deleted: boolean;
  /** A version published while the change is on screen, offered and not switched to (D10). */
  readonly announced: number | null;
}

/**
 * A change's details (`GET /api/bundles/:id`): title, status, versions, reviews. Provided by the change page;
 * refetched on the change's own events, marked deleted on `bundle-deleted`, and a newly published version is
 * announced in {@link ChangeState.announced} (add-web D10, D11, D13).
 */
export const ChangeStore = signalStore(
  withState<ChangeState>({
    id: null,
    detail: null,
    loading: true,
    error: null,
    deleted: false,
    announced: null,
  }),
  withComputed((store) => ({
    reviews: computed(() => store.detail()?.reviews ?? []),
    versions: computed(() => store.detail()?.versions ?? []),
    latest: computed(() => store.detail()?.latestVersion ?? null),
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    /** Shows the change with this id. */
    async open(id: string): Promise<void> {
      if (store.id() === id) return;
      patchState(store, {
        id,
        detail: null,
        loading: true,
        error: null,
        deleted: false,
        announced: null,
      });
      await this.refresh();
    },

    /** Fetches the details again. */
    async refresh(): Promise<void> {
      const id = store.id();
      if (id === null) return;
      const answer = await api.get(apiPaths.bundle(id), bundleDetailSchema);
      if (store.id() !== id) return;
      patchState(
        store,
        answer.ok
          ? { detail: answer.value, loading: false, error: null }
          : { loading: false, error: answer.error },
      );
    },

    /** Deletes the change (`DELETE /api/bundles/:id?confirm=<id>`, D13). */
    async remove(): Promise<Result<void, RequestFailure>> {
      const id = store.id() ?? '';
      const answer = await api.act('DELETE', apiPaths.bundle(id), undefined, {
        confirm: id,
      });
      if (answer.ok) patchState(store, { deleted: true });
      return answer;
    },

    /** The announced version was seen (gone to, or dismissed). */
    dismissAnnounced(): void {
      patchState(store, { announced: null });
    },
  })),
  withHooks({
    onInit(store, events = inject(ApiEvents)) {
      events
        .on([
          'bundle-deleted',
          'version-published',
          'status-changed',
          'review-submitted',
        ])
        .pipe(takeUntilDestroyed())
        .subscribe((event) => {
          if (event !== undefined && event.id !== store.id()) return;
          if (event?.type === 'bundle-deleted') {
            patchState(store, { deleted: true });
            return;
          }
          if (event?.type === 'version-published')
            patchState(store, { announced: event.version });
          void store.refresh();
        });
    },
  }),
);
