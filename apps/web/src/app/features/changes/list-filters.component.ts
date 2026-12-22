import {
  Component,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { debounce, form, FormField } from '@angular/forms/signals';
import type { BundleStatus } from '@changebook/format/contract';

import type { ListFilters, StatusFilter } from '../../data/change-list';
import { FieldDirective } from '../../shared/field.directive';
import { IconComponent } from '../../shared/icon.component';
import { STATUS_LABELS, STATUSES } from '../../shared/status';

/** The status dot's colour class per status (the word is beside it). */
const DOTS: Readonly<Record<BundleStatus, string>> = {
  draft: 'bg-draft',
  'in-review': 'bg-review',
  'changes-requested': 'bg-changes',
  approved: 'bg-approved',
  merged: 'bg-merged',
  closed: 'bg-closed',
};

interface StatusOption {
  readonly value: StatusFilter;
  readonly label: string;
  readonly dot: string | null;
}

const OPTIONS: readonly StatusOption[] = [
  { value: 'open', label: 'Open', dot: null },
  ...STATUSES.map((status) => ({
    value: status,
    label: STATUS_LABELS[status],
    dot: DOTS[status],
  })),
  { value: 'all', label: 'All', dot: null },
];

/**
 * The list's filters (add-web 2.2): status chips (open, each status, all), the repo, and a search. Emits the
 * filters the person picked; the page puts them in the URL.
 */
@Component({
  selector: 'app-list-filters',
  imports: [FieldDirective, FormField, IconComponent],
  host: { class: 'flex flex-wrap items-center gap-x-4 gap-y-3' },
  template: `
    <div class="flex flex-wrap gap-1.5" role="group" aria-label="Status">
      @for (option of options; track option.value) {
        <button
          type="button"
          class="inline-flex h-7 items-center gap-1.5 rounded-pill border px-2.75 text-label font-medium transition-[background-color,border-color,color] duration-(--app-press) ease-app"
          [class]="
            option.value === filters().status
              ? 'border-ink bg-ink text-paper'
              : 'border-edge bg-paper text-graphite hover:border-crease hover:text-ink'
          "
          [attr.aria-pressed]="option.value === filters().status"
          (click)="pick({ status: option.value })"
        >
          @if (option.dot) {
            <span
              class="size-1.75 rounded-full"
              [class]="option.dot"
              aria-hidden="true"
            ></span>
          }
          {{ option.label }}
        </button>
      }
    </div>
    <span class="flex-1 max-phone:hidden"></span>
    <label class="sr-only" for="list-repo">Repository</label>
    <select
      id="list-repo"
      appField
      class="min-w-40 pr-2"
      (change)="pickRepo($event)"
    >
      <!-- Chosen on the options: a value on the select is lost when its options come later than it. -->
      <option value="" [selected]="filters().repo === ''">
        All repositories
      </option>
      @for (repo of repos(); track repo) {
        <option [value]="repo" [selected]="repo === filters().repo">
          {{ repo }}
        </option>
      }
    </select>
    <div class="relative w-60 max-phone:w-full">
      <app-icon
        name="search"
        class="pointer-events-none absolute top-2.25 left-2.5 size-4 text-mist"
      />
      <label class="sr-only" for="list-search">Search changes</label>
      <input
        id="list-search"
        type="search"
        appField
        class="w-full pl-8"
        placeholder="Search titles and summaries"
        [formField]="searchForm.q"
      />
    </div>
  `,
})
export class ListFiltersComponent {
  readonly filters = input.required<ListFilters>();
  readonly repos = input.required<readonly string[]>();

  readonly filtersChange = output<ListFilters>();

  readonly options = OPTIONS;
  readonly search = signal({ q: '' });
  readonly searchForm = form(this.search, (path) => {
    debounce(path.q, 300);
  });
  readonly #typed = computed(() => this.search().q.trim());

  constructor() {
    // The URL's search fills the field (on load, Back); what is typed goes out once it settles.
    effect(() => {
      const q = this.filters().q;
      if (untracked(this.#typed) !== q) this.search.set({ q });
    });
    effect(() => {
      const q = this.#typed();
      if (q !== untracked(this.filters).q) this.pick({ q });
    });
  }

  pick(change: Partial<ListFilters>): void {
    this.filtersChange.emit({ ...this.filters(), ...change });
  }

  pickRepo(event: Event): void {
    this.pick({ repo: (event.target as HTMLSelectElement).value });
  }
}
