import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import { MenuDirective, MenuItemDirective } from '../../shared/menu.directive';

/** A version as the picker lists it. */
export interface VersionItem {
  readonly version: number;
  /** "Latest · approved", "Changes requested", "Approved", "Plan", "Plan approved". */
  readonly tag: string;
  /** The tag's colour: the status text tokens, or ink for "latest". */
  readonly tagClass: string;
  readonly when: string;
  readonly publisher: string;
  /** The first line of its note, or the title for v1. */
  readonly note: string;
}

/**
 * The version picker (add-web D10): "v2 of 2" in the header; its menu lists every version with its time, publisher,
 * the first line of its note and its outcome, and links to what changed in the version shown. `v` opens it.
 */
@Component({
  selector: 'app-version-picker',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    IconComponent,
    MenuDirective,
    MenuItemDirective,
    RouterLink,
  ],
  template: `
    <button
      type="button"
      appButton
      class="gap-1.5 px-2.5"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="[
        {
          originX: 'end',
          originY: 'bottom',
          overlayX: 'end',
          overlayY: 'top',
          offsetY: 6,
        },
        {
          originX: 'start',
          originY: 'bottom',
          overlayX: 'start',
          overlayY: 'top',
          offsetY: 6,
        },
      ]"
      title="Versions (v)"
      aria-keyshortcuts="v"
      [attr.aria-label]="
        'Version ' + current() + ' of ' + latest() + ', pick a version'
      "
    >
      <span class="font-mono text-address font-semibold">v{{ current() }}</span>
      <span class="font-normal text-mist">of {{ latest() }}</span>
      <app-icon name="down" class="size-3.5 text-mist" />
    </button>
    <ng-template #menu>
      <div
        cdkMenu
        appMenu
        [menuWidth]="340"
        class="max-phone:w-[calc(100vw-24px)]!"
      >
        @for (item of versions(); track item.version) {
          <a
            cdkMenuItem
            appMenuItem
            class="grid! grid-cols-[34px_1fr_auto] items-baseline gap-x-2.5 gap-y-0.5"
            [routerLink]="['/c', bundleId(), 'v', item.version]"
            queryParamsHandling="merge"
            [attr.aria-current]="item.version === current()"
          >
            <span class="font-mono text-address font-semibold"
              >v{{ item.version }}</span
            >
            <span class="text-tag font-strong" [class]="item.tagClass">{{
              item.tag
            }}</span>
            <span class="text-right text-caption text-mist tabular-nums">{{
              item.when
            }}</span>
            <span class="col-start-2 col-end-4 text-note text-graphite">{{
              item.note
            }}</span>
          </a>
        }
        <div
          class="mt-1.5 flex items-center justify-between gap-3 border-t border-seam px-2.5 pt-2 pb-1 text-note"
        >
          <span class="truncate text-mist">{{ publishers() }}</span>
          @if (whatChanged(); as link) {
            <a
              cdkMenuItem
              [routerLink]="link"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-small font-medium text-ink no-underline hover:underline"
            >
              <app-icon name="compare" class="size-3.5" />What changed in v{{
                current()
              }}
            </a>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class VersionPickerComponent {
  readonly bundleId = input.required<string>();
  readonly current = input.required<number>();
  readonly latest = input.required<number>();
  readonly versions = input.required<readonly VersionItem[]>();

  private readonly trigger = viewChild.required(CdkMenuTrigger);

  readonly whatChanged = computed(() =>
    this.current() > 1
      ? ['/c', this.bundleId(), 'compare', this.current() - 1, this.current()]
      : null,
  );
  readonly publishers = computed(() => {
    const names = [...new Set(this.versions().map((v) => v.publisher))];
    if (names.length !== 1) return `${this.versions().length} versions`;
    return this.versions().length === 1
      ? `By ${names[0]}`
      : `All by ${names[0]}`;
  });

  /** Opens the menu (the key `v`). */
  open(): void {
    this.trigger().open();
  }
}
