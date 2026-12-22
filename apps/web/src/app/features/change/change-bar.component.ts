import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Phase } from '@changebook/format';
import type { BundleStatus } from '@changebook/format/contract';

import type { ChangeTab } from '../../data/references';
import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import type { IconName } from '../../shared/icons';
import { KeyDirective } from '../../shared/key.directive';
import { StatusChipComponent } from '../../shared/status-chip.component';
import { commentLabel } from './change-view';

/** A tab as the bar shows it. */
export interface TabItem {
  readonly tab: ChangeTab;
  readonly label: string;
  readonly icon: IconName;
  /** A count after the label ("7" files, "1" open thread), or null. */
  readonly count: string | null;
  /** The count in pencil (open threads). */
  readonly pencil: boolean;
}

/**
 * The change view's sticky bar (DESIGN.md "Layout"): the tabs under the header, over a crease rule, and the
 * Comment toggle with the drafts in the feedback at the right; it sticks to the top of the window, `--bar-h` high
 * (48 px; 44 px plus the safe area on phones), and every other sticky part sits below it. Once the header has
 * scrolled out (`revealed`) it shows the change's title and status on the left too, on laptops only (for the
 * eye: the header's `h1` stays the heading), and, on phones too, a home link to the list of changes, since the app
 * bar is out of reach. The tabs and the toggle live here only, so they are one focus stop
 * each, wherever the page is scrolled.
 */
@Component({
  selector: 'app-change-bar',
  imports: [
    ButtonDirective,
    IconComponent,
    KeyDirective,
    RouterLink,
    StatusChipComponent,
  ],
  host: {
    class:
      'sticky top-0 z-20 block h-(--bar-h) border-b border-crease bg-ground/94 px-gutter backdrop-blur-sm max-phone:px-0 max-phone:pt-[env(safe-area-inset-top,0px)]',
    '[attr.data-revealed]': 'revealed() ? "" : null',
  },
  template: `
    <div class="flex h-full items-stretch">
      <div
        class="flex shrink-0 items-center overflow-hidden transition-[max-width,opacity,visibility] duration-(--app-move) ease-app"
        [class]="
          revealed() ? 'max-w-13 opacity-100' : 'invisible max-w-0 opacity-0'
        "
      >
        <a
          routerLink="/"
          class="mr-2 grid size-8.5 place-items-center rounded-control text-graphite hover:bg-quiet hover:text-ink focus-visible:-outline-offset-2 max-phone:mr-0 max-phone:ml-1.5"
          aria-label="All changes"
          title="All changes"
        >
          <app-icon name="home" class="size-4" />
        </a>
      </div>
      <div
        class="flex min-w-0 shrink-0 items-center gap-2.5 overflow-hidden transition-[max-width,opacity] duration-(--app-move) ease-app max-phone:hidden"
        [class]="revealed() ? 'max-w-[34%] opacity-100' : 'max-w-0 opacity-0'"
        aria-hidden="true"
      >
        <span class="truncate text-ui font-semibold text-ink">{{
          title()
        }}</span>
        <app-status-chip [status]="status()" [phase]="phase()" />
        <span class="mx-3 h-5 w-px shrink-0 bg-crease"></span>
      </div>
      <nav
        class="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] max-phone:pl-1.5 max-phone:mask-r-from-85%"
        aria-label="Change"
      >
        @for (item of tabs(); track item.tab; let i = $index) {
          <a
            class="relative inline-flex shrink-0 items-center gap-2 px-3 text-ui font-medium whitespace-nowrap no-underline transition-[color] duration-(--app-press) ease-app focus-visible:-outline-offset-2 max-phone:px-2.5"
            [class]="
              item.tab === tab()
                ? 'text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-ink'
                : 'text-graphite hover:text-ink'
            "
            [routerLink]="[]"
            [queryParams]="{
              tab: item.tab === 'walkthrough' ? null : item.tab,
              at: null,
            }"
            queryParamsHandling="merge"
            [attr.aria-current]="item.tab === tab() ? 'page' : null"
            [attr.aria-keyshortcuts]="i + 1"
          >
            <app-icon [name]="item.icon" class="size-3.75 max-phone:hidden" />{{
              item.label
            }}
            @if (item.count) {
              <span
                class="text-caption tabular-nums"
                [class]="
                  item.pencil ? 'font-semibold text-pencil-text' : 'text-mist'
                "
                >{{ item.count }}</span
              >
            }
          </a>
        }
      </nav>
      <div
        class="flex shrink-0 items-center pl-3 max-phone:pr-3 max-phone:pl-1"
      >
        <button
          type="button"
          appButton
          class="max-phone:h-8.5 max-phone:min-w-8.5 max-phone:px-2"
          [attr.aria-pressed]="commenting()"
          aria-keyshortcuts="c"
          title="Comment (c)"
          [attr.aria-label]="label()"
          (click)="commentToggle.emit()"
        >
          <app-icon name="comment" />
          <span class="max-phone:hidden">Comment</span>
          @if (drafts() > 0) {
            <span
              class="inline-grid h-4.5 min-w-4.5 place-items-center rounded-pill border-[1.5px] border-dashed px-1 text-caption font-semibold tabular-nums"
              [class]="
                commenting()
                  ? 'border-paper/70 text-paper'
                  : 'border-pencil-ring text-pencil-text'
              "
              aria-hidden="true"
              >{{ drafts() }}</span
            >
          }
          <kbd
            appKey
            [tone]="commenting() ? 'on-fill' : 'light'"
            class="max-phone:hidden"
            >c</kbd
          >
        </button>
      </div>
    </div>
  `,
})
export class ChangeBarComponent {
  readonly title = input.required<string>();
  readonly status = input.required<BundleStatus>();
  /** The latest version's phase, for the status's word. */
  readonly phase = input<Phase>('build');
  readonly tabs = input.required<readonly TabItem[]>();
  readonly tab = input.required<ChangeTab>();
  readonly commenting = input(false);
  /** Draft comments in the feedback, not sent yet. */
  readonly drafts = input(0);
  /** The header has scrolled out: the bar shows the home link and the title (laptops). */
  readonly revealed = input(false);

  readonly commentToggle = output();

  readonly label = computed(() => commentLabel(this.drafts()));
}
