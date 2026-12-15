import {
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';

import {
  filtersOf,
  paramsOf,
  repoNames,
  type ListFilters,
} from '../../data/change-list';
import { ChangeListStore } from '../../data/change-list.store';
import { SessionStore } from '../../data/session.store';
import { AppBarComponent } from '../../shared/app-bar.component';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { ChangeRowComponent } from './change-row.component';
import { ListFiltersComponent } from './list-filters.component';

/**
 * The start page (`/?status=&repo=&q=`, add-web 2.2): the changes, open ones first and newest first, filtered by
 * the URL, updated live.
 */
@Component({
  selector: 'app-change-list-page',
  imports: [AppBarComponent, ChangeRowComponent, ListFiltersComponent],
  providers: [ChangeListStore],
  host: { class: 'block min-h-dvh' },
  template: `
    <app-app-bar
      [crumbs]="[{ label: 'Changes' }]"
      [name]="session.name()"
      (keys)="shortcuts.showHelp()"
      (logout)="session.logout()"
    />
    <main
      class="mx-auto max-w-260 px-gutter pt-6 pb-24 max-phone:px-0 max-phone:pt-4"
    >
      <div class="mb-4 flex items-baseline gap-3 max-phone:px-4">
        <h1 class="m-0 text-display text-ink max-phone:text-headline">
          Changes
        </h1>
        @if (!store.loading()) {
          <span class="text-label text-mist tabular-nums">{{ count() }}</span>
        }
      </div>
      <app-list-filters
        class="mb-4 max-phone:px-4"
        [filters]="store.filters()"
        [repos]="repos()"
        (filtersChange)="show($event)"
      />
      <section
        class="sheet overflow-hidden max-phone:rounded-none max-phone:shadow-none"
        aria-label="Changes"
        aria-live="polite"
      >
        @if (store.error(); as error) {
          <p
            class="m-0 px-5 py-10 text-center text-ui text-del-text"
            role="alert"
          >
            {{ error }}
          </p>
        } @else if (store.loading() && store.changes().length === 0) {
          <p class="m-0 px-5 py-10 text-center text-ui text-mist">
            Loading changes…
          </p>
        } @else {
          @for (change of store.changes(); track change.id) {
            <app-change-row
              class="border-b border-seam last:border-b-0"
              [change]="change"
            />
          } @empty {
            <div class="px-5 py-12 text-center">
              <p class="m-0 text-ui font-medium text-ink">{{ emptyTitle() }}</p>
              <p class="mt-1 mb-0 text-note text-mist">{{ emptyHint() }}</p>
            </div>
          }
        }
      </section>
    </main>
  `,
})
export class ChangeListPageComponent {
  readonly store = inject(ChangeListStore);
  readonly session = inject(SessionStore);
  readonly shortcuts = inject(ShortcutRegistry);
  readonly #router = inject(Router);

  /** The URL's filters (`?status=&repo=&q=`). */
  readonly status = input<string>();
  readonly repo = input<string>();
  readonly q = input<string>();

  readonly #filters = computed(() =>
    filtersOf({ status: this.status(), repo: this.repo(), q: this.q() }),
  );
  readonly repos = computed(() =>
    repoNames(this.store.changes(), this.store.filters().repo),
  );
  readonly count = computed(() => {
    const n = this.store.changes().length;
    return n === 1 ? '1 change' : `${n} changes`;
  });
  readonly #filtered = computed(() => {
    const filters = this.store.filters();
    return filters.status !== 'open' || filters.repo !== '' || filters.q !== '';
  });
  readonly emptyTitle = computed(() =>
    this.#filtered() ? 'No change matches these filters.' : 'No open changes.',
  );
  readonly emptyHint = computed(() =>
    this.#filtered()
      ? 'Clear the search or pick another status.'
      : 'Agents publish changes with the changebook skill; they show up here as they arrive.',
  );

  constructor() {
    effect(() => {
      const filters = this.#filters();
      untracked(() => void this.store.load(filters));
    });
  }

  show(filters: ListFilters): void {
    void this.#router.navigate([], {
      queryParams: paramsOf(filters),
      replaceUrl: filters.q !== this.store.filters().q,
    });
  }
}
