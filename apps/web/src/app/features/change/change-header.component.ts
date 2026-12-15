import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Phase } from '@changebook/format';
import type { BundleStatus } from '@changebook/format/contract';

import { AvatarComponent } from '../../shared/avatar.component';
import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import { MenuDirective, MenuItemDirective } from '../../shared/menu.directive';
import { PhaseChipComponent } from '../../shared/phase-chip.component';
import { StatusChipComponent } from '../../shared/status-chip.component';
import {
  VersionPickerComponent,
  type VersionItem,
} from './version-picker.component';

/** The facts line under the title. */
export interface ChangeFacts {
  readonly author: string;
  readonly repo: string;
  readonly branch: string | null;
  readonly additions: number;
  readonly deletions: number;
  readonly openThreads: number;
}

/** The header's Approve button: "Approve" / "Approved", on a plan "Approve plan" / "Plan approved" (D2). */
export const approveLabel = (phase: Phase, approved: boolean): string =>
  phase === 'plan'
    ? approved
      ? 'Plan approved'
      : 'Approve plan'
    : approved
      ? 'Approved'
      : 'Approve';

/**
 * The change view's header (add-web D3) on the ground: the title with what the version is ("Plan" or "Change",
 * add-plan-phase D2) and the change's status, the facts line and the actions (version picker, Compare, Approve
 * ("Approve plan" on a plan), More with "Delete change…"). It scrolls away; the tabs and the Comment toggle
 * below it are the sticky bar's (`ChangeBarComponent`).
 */
@Component({
  selector: 'app-change-header',
  imports: [
    AvatarComponent,
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    IconComponent,
    MenuDirective,
    MenuItemDirective,
    PhaseChipComponent,
    RouterLink,
    StatusChipComponent,
    VersionPickerComponent,
  ],
  host: {
    class:
      'block px-gutter pt-5.5 pb-4.5 max-phone:px-4 max-phone:pt-4 max-phone:pb-3.5',
  },
  template: `
    <div class="flex items-start gap-6 max-phone:flex-col max-phone:gap-3">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-3" data-cb-target="bundle">
          <h1
            class="m-0 text-display text-balance text-ink max-phone:text-headline"
          >
            {{ title() }}
          </h1>
          <span class="flex items-center gap-1.5">
            <app-phase-chip [phase]="phase()" />
            <app-status-chip [status]="status()" [phase]="latestPhase()" />
          </span>
        </div>
        <div
          class="mt-2.5 flex flex-wrap items-center gap-x-4.5 gap-y-1.5 text-note text-graphite max-phone:gap-x-3.5 max-phone:text-label"
        >
          <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
            <app-avatar [name]="facts().author" kind="agent" [size]="18" />{{
              facts().author
            }}
          </span>
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <app-icon name="branch" class="size-3.5 text-mist" />
            <code class="truncate text-label text-ink">{{ facts().repo }}</code>
            @if (facts().branch; as branch) {
              <span class="text-mist">/</span
              ><code class="truncate text-label text-ink">{{ branch }}</code>
            }
          </span>
          <span
            class="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums"
          >
            <span class="font-strong text-add-text"
              >+{{ facts().additions }}</span
            >
            <span class="font-strong text-del-text"
              >−{{ facts().deletions }}</span
            >
            <span
              class="inline-flex h-1.5 w-14 overflow-hidden rounded-full bg-del-num"
              aria-hidden="true"
            >
              <i
                class="block h-full bg-add-bar"
                [style.width.%]="addShare()"
              ></i>
              <b
                class="block h-full bg-del-bar"
                [style.width.%]="100 - addShare()"
              ></b>
            </span>
            <span class="sr-only"
              >{{ facts().additions }} lines added,
              {{ facts().deletions }} removed</span
            >
          </span>
          @if (facts().openThreads > 0) {
            <span
              class="inline-flex items-center gap-1.5 font-strong whitespace-nowrap text-pencil-text"
            >
              <span
                class="size-2 rounded-full bg-pencil"
                aria-hidden="true"
              ></span
              >{{ threadsText() }}
            </span>
          }
        </div>
      </div>
      <div class="flex shrink-0 items-center gap-2 pt-px max-phone:w-full">
        <app-version-picker
          class="max-phone:mr-auto"
          [bundleId]="bundleId()"
          [current]="version()"
          [latest]="latest()"
          [versions]="versions()"
        />
        @if (compareLink(); as link) {
          <a appButton [routerLink]="link" class="max-phone:hidden">
            <app-icon name="compare" />Compare
          </a>
        }
        <button
          type="button"
          appButton
          variant="primary"
          [disabled]="approved()"
          (click)="approve.emit()"
        >
          <app-icon name="check" />{{ approveLabel() }}
        </button>
        <button
          type="button"
          appButton
          size="icon"
          variant="ghost"
          class="max-phone:hidden"
          aria-label="More actions"
          [cdkMenuTriggerFor]="more"
          [cdkMenuPosition]="[
            {
              originX: 'end',
              originY: 'bottom',
              overlayX: 'end',
              overlayY: 'top',
              offsetY: 6,
            },
          ]"
        >
          <app-icon name="more" />
        </button>
        <ng-template #more>
          <div cdkMenu appMenu [menuWidth]="220">
            <button
              type="button"
              cdkMenuItem
              appMenuItem
              class="text-del-text"
              (cdkMenuItemTriggered)="deleteChange.emit()"
            >
              <app-icon name="delete" />Delete change…
            </button>
          </div>
        </ng-template>
      </div>
    </div>
  `,
})
export class ChangeHeaderComponent {
  readonly bundleId = input.required<string>();
  readonly title = input.required<string>();
  readonly status = input.required<BundleStatus>();
  /** The phase of the version shown: the chip and the Approve button. */
  readonly phase = input<Phase>('build');
  /** The phase of the latest version: the status's word ("Plan approved"). */
  readonly latestPhase = input<Phase>('build');
  readonly facts = input.required<ChangeFacts>();
  readonly version = input.required<number>();
  readonly latest = input.required<number>();
  readonly versions = input.required<readonly VersionItem[]>();
  /** The version shown is the approved one. */
  readonly approved = input(false);

  readonly approve = output();
  readonly deleteChange = output();

  private readonly picker = viewChild.required(VersionPickerComponent);

  readonly approveLabel = computed(() =>
    approveLabel(this.phase(), this.approved()),
  );
  readonly compareLink = computed(() =>
    this.latest() > 1
      ? [
          '/c',
          this.bundleId(),
          'compare',
          Math.max(1, Math.min(this.version(), this.latest()) - 1),
          Math.max(2, this.version()),
        ]
      : null,
  );
  readonly addShare = computed(() => {
    const { additions, deletions } = this.facts();
    const total = additions + deletions;
    return total === 0 ? 50 : Math.round((additions / total) * 100);
  });
  readonly threadsText = computed(() =>
    this.facts().openThreads === 1
      ? '1 open thread'
      : `${this.facts().openThreads} open threads`,
  );

  /** Opens the version picker (the key `v`). */
  openVersions(): void {
    this.picker().open();
  }
}
