import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { BundleSummary } from '@changebook/format/contract';

import { PhaseChipComponent } from '../../shared/phase-chip.component';
import { StatusChipComponent } from '../../shared/status-chip.component';
import { relativeTime } from '../../shared/time';

/**
 * One change in the list: title, repo and branch, version, author, last update, open threads, the "Plan" chip while
 * its latest version is a plan (add-plan-phase D2) and the status.
 */
@Component({
  selector: 'app-change-row',
  imports: [PhaseChipComponent, RouterLink, StatusChipComponent],
  host: { class: 'block' },
  template: `
    <a
      [routerLink]="['/c', change().id]"
      class="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 px-5 py-3.5 text-ink no-underline transition-[background-color] duration-(--app-press) ease-app hover:bg-wash max-phone:grid-cols-1 max-phone:px-4"
    >
      <span class="min-w-0">
        <span
          class="block truncate text-ui font-medium group-hover:underline group-hover:decoration-edge group-hover:underline-offset-3"
          >{{ change().title }}</span
        >
        <span
          class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-label text-mist"
        >
          <span class="font-mono text-address text-graphite">{{
            where()
          }}</span>
          <span class="font-mono text-address font-semibold text-graphite"
            >v{{ change().latestVersion }}</span
          >
          <span>{{ change().author }}</span>
          <time
            [attr.datetime]="change().updatedAt"
            [title]="change().updatedAt"
            >{{ updated() }}</time
          >
        </span>
      </span>
      <span class="flex items-center gap-3 max-phone:mt-1">
        @if (change().openThreads > 0) {
          <span
            class="inline-flex items-center gap-1.5 text-label font-strong text-pencil-text tabular-nums"
          >
            <span
              class="size-2 rounded-full bg-pencil"
              aria-hidden="true"
            ></span>
            {{ threads() }}
          </span>
        }
        @if (phase() === 'plan') {
          <app-phase-chip phase="plan" />
        }
        <app-status-chip [status]="change().status" [phase]="phase()" />
      </span>
    </a>
  `,
})
export class ChangeRowComponent {
  readonly change = input.required<BundleSummary>();
  /** Now, for the relative time (the page ticks it). */
  readonly now = input<number>(Date.now());

  /** The latest version's phase; a server before format 2 sends none: a build. */
  readonly phase = computed(() => this.change().phase ?? 'build');
  readonly where = computed(() => {
    const { name, branch } = this.change().repo;
    return branch === undefined ? name : `${name} / ${branch}`;
  });
  readonly updated = computed(() =>
    relativeTime(this.change().updatedAt, this.now()),
  );
  readonly threads = computed(() =>
    this.change().openThreads === 1
      ? '1 open thread'
      : `${this.change().openThreads} open threads`,
  );
}
