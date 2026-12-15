import { Component, input, output } from '@angular/core';

import type { BacklinkRow } from '../../data/references';
import { IconComponent } from '../icon.component';
import type { IconName } from '../icons';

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
 * The back-links of one requirement, scenario, section or task in the Spec tab (D7): "Referenced by" and a chip per
 * place that refers to it; a chip goes back there. Nothing shows when nothing refers to it.
 */
@Component({
  selector: 'app-spec-backlinks',
  imports: [IconComponent],
  host: { class: 'contents' },
  template: `
    @if (rows().length > 0) {
      <div class="flex flex-wrap items-center gap-1.5">
        <span class="mr-0.5 text-caption font-strong text-mist"
          >Referenced by</span
        >
        @for (row of rows(); track row.place) {
          <button
            type="button"
            class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-small border border-hairline bg-wash py-0.5 pr-2 pl-1.5 text-label text-graphite transition-[background-color,border-color] duration-(--app-press) ease-app hover:border-crease hover:bg-paper hover:text-ink"
            [title]="row.excerpt === '' ? row.place : row.excerpt"
            (click)="reveal.emit(row.place)"
          >
            <app-icon
              [name]="icons[row.kind] ?? 'walkthrough'"
              class="size-3.5 text-mist"
            />
            <span class="truncate">{{ row.where }}</span>
          </button>
        }
      </div>
    }
  `,
})
export class SpecBacklinksComponent {
  readonly rows = input.required<readonly BacklinkRow[]>();
  readonly reveal = output<string>();

  readonly icons = ICON_OF;
}
