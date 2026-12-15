import { Component, input, output } from '@angular/core';

import type { BacklinkRow } from '../../data/references';
import { IconComponent } from '../../shared/icon.component';
import type { IconName } from '../../shared/icons';

const ICON_OF: Readonly<Record<string, IconName>> = {
  node: 'node',
  block: 'walkthrough',
  step: 'walkthrough',
  section: 'design',
  document: 'design',
  requirement: 'spec',
  scenario: 'spec',
  task: 'spec',
};

/**
 * "Referenced by" at the top of the context pane (D3): the places that refer to the open target, each a button
 * that goes back there.
 */
@Component({
  selector: 'app-referenced-by',
  imports: [IconComponent],
  host: { class: 'block border-b border-seam bg-wash px-4 py-2.5' },
  template: `
    <h4 class="m-0 mb-1 text-caption font-strong text-mist">Referenced by</h4>
    @if (rows().length === 0) {
      <p class="m-0 py-1 text-note text-mist">
        Nothing in this version refers here.
      </p>
    } @else {
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
        @for (row of rows(); track row.place) {
          <li>
            <button
              type="button"
              class="-mx-2 grid w-[calc(100%+16px)] grid-cols-[16px_auto_1fr] items-center gap-2 rounded-control border-0 bg-transparent px-2 py-1 text-left text-note whitespace-nowrap text-charcoal transition-[background-color] duration-(--app-press) ease-app hover:bg-quiet"
              [title]="row.place"
              (click)="reveal.emit(row.place)"
            >
              <app-icon
                [name]="icons[row.kind] ?? 'walkthrough'"
                class="size-3.5 text-mist"
              />
              <span class="font-strong text-graphite">{{ row.where }}</span>
              <span class="truncate">{{ row.excerpt }}</span>
            </button>
          </li>
        }
      </ul>
    }
  `,
})
export class ReferencedByComponent {
  readonly rows = input.required<readonly BacklinkRow[]>();
  readonly reveal = output<string>();

  readonly icons = ICON_OF;
}
