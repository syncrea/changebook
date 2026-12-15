import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import { MenuDirective, MenuItemDirective } from '../../shared/menu.directive';
import type { PickerEntry } from './compare-view';

/**
 * One of the compare page's two version pickers (D10): a button with the version, and a menu of every version
 * with its time and note. Versions that cannot be picked on this side are shown, dimmed.
 */
@Component({
  selector: 'app-compare-picker',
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
          originX: 'start',
          originY: 'bottom',
          overlayX: 'start',
          overlayY: 'top',
          offsetY: 6,
        },
        {
          originX: 'end',
          originY: 'bottom',
          overlayX: 'end',
          overlayY: 'top',
          offsetY: 6,
        },
      ]"
      [attr.aria-label]="label() + ' version ' + version() + ', pick another'"
    >
      <span class="font-mono text-address font-semibold">v{{ version() }}</span>
      <app-icon name="down" class="size-3.5 text-mist" />
    </button>
    <ng-template #menu>
      <div
        cdkMenu
        appMenu
        [menuWidth]="320"
        class="max-phone:w-[calc(100vw-24px)]!"
      >
        @for (item of items(); track item.version) {
          @if (item.link; as link) {
            <a
              cdkMenuItem
              appMenuItem
              class="grid! grid-cols-[34px_1fr_auto] items-baseline gap-x-2.5"
              [routerLink]="link"
              [attr.aria-current]="item.current"
            >
              <span class="font-mono text-address font-semibold"
                >v{{ item.version }}</span
              >
              <span class="truncate text-note text-graphite">{{
                item.note
              }}</span>
              <span class="text-right text-caption text-mist tabular-nums">{{
                item.when
              }}</span>
            </a>
          } @else {
            <button
              type="button"
              cdkMenuItem
              appMenuItem
              disabled
              class="grid! grid-cols-[34px_1fr_auto] items-baseline gap-x-2.5 opacity-45"
            >
              <span class="font-mono text-address font-semibold"
                >v{{ item.version }}</span
              >
              <span class="truncate text-note text-graphite">{{
                item.note
              }}</span>
              <span class="text-right text-caption text-mist tabular-nums">{{
                item.when
              }}</span>
            </button>
          }
        }
      </div>
    </ng-template>
  `,
})
export class ComparePickerComponent {
  /** `From` or `To`, for the button's label. */
  readonly label = input.required<string>();
  readonly version = input.required<number>();
  /** Every version, newest first. */
  readonly items = input.required<readonly PickerEntry[]>();
}
