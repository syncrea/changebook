import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { IconComponent } from '../../shared/icon.component';
import { STATUS_CLASSES, STATUS_WORDS, type TextRow } from './compare-view';
import { TextPartsComponent, type TextUnit } from './text-parts.component';

/**
 * The walkthrough's steps (D10 §3) or the OpenSpec change's documents and requirements (§4) compared: each one that
 * differs with its title, what happened to it, a link to it in the change view and its blocks or lines as word
 * diffs; the unchanged ones folded into a count that opens.
 */
@Component({
  selector: 'app-compare-texts',
  imports: [IconComponent, RouterLink, TextPartsComponent],
  host: { class: 'block' },
  template: `
    @if (rows().length > 0) {
      <div class="flex flex-col gap-7">
        @for (row of view(); track row.key) {
          <article>
            <header
              class="mb-2.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5"
            >
              <h3
                class="m-0 min-w-0 text-ink"
                [class]="
                  row.address
                    ? 'font-mono text-address font-medium'
                    : 'text-title'
                "
              >
                <a
                  class="text-ink no-underline hover:underline"
                  [routerLink]="row.link.commands"
                  [queryParams]="row.link.queryParams"
                  >{{ row.title }}</a
                >
              </h3>
              <span class="text-label" [class]="row.statusClass">{{
                row.statusWord
              }}</span>
              <span class="flex-1"></span>
              <a
                tabindex="-1"
                class="inline-flex items-center gap-1 rounded-small px-1.5 py-0.5 text-label text-graphite no-underline hover:bg-wash hover:text-ink max-phone:hidden"
                [routerLink]="row.link.commands"
                [queryParams]="row.link.queryParams"
                >Open in {{ row.in }}<app-icon name="next" class="size-3.5"
              /></a>
            </header>
            @if (row.parts.length > 0) {
              <app-text-parts
                class="text-ui"
                [class.max-w-story]="unit() === 'paragraph'"
                [parts]="row.parts"
                [unit]="unit()"
              />
            } @else if (row.status === 'added') {
              <p class="m-0 text-ui text-mist">New in v{{ to() }}.</p>
            } @else if (row.status === 'removed') {
              <p class="m-0 text-ui text-mist">Not in v{{ to() }} any more.</p>
            }
          </article>
        }
      </div>
    } @else {
      <p class="m-0 text-ui text-mist">{{ empty() }}</p>
    }
    @if (unchanged().length > 0) {
      <button
        type="button"
        class="mt-4 -ml-1.5 inline-flex items-center gap-1.5 rounded-small border-0 bg-transparent px-1.5 py-0.5 text-label text-mist hover:bg-wash hover:text-ink"
        [attr.aria-expanded]="showUnchanged()"
        (click)="showUnchanged.set(!showUnchanged())"
      >
        <app-icon [name]="showUnchanged() ? 'up' : 'down'" class="size-3.5" />{{
          unchangedLabel()
        }}
      </button>
      @if (showUnchanged()) {
        <ul class="m-0 mt-1 list-none p-0 pl-6">
          @for (name of unchanged(); track $index) {
            <li class="py-0.5 text-note text-graphite">{{ name }}</li>
          }
        </ul>
      }
    }
  `,
})
export class CompareTextsComponent {
  readonly rows = input.required<readonly TextRow[]>();
  readonly unchanged = input.required<readonly string[]>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  /** Steps are paragraphs; OpenSpec documents are compared by line. */
  readonly unit = input<TextUnit>('paragraph');
  /** What it says when nothing differs. */
  readonly empty = input.required<string>();
  /** What the unchanged ones are called: `step`, `document`. */
  readonly noun = input.required<string>();

  readonly showUnchanged = signal(false);

  readonly view = computed(() =>
    this.rows().map((row) => ({
      ...row,
      statusWord: STATUS_WORDS[row.status],
      statusClass: STATUS_CLASSES[row.status],
      in: `v${row.status === 'removed' ? this.from() : this.to()}`,
    })),
  );

  readonly unchangedLabel = computed(() => {
    const count = this.unchanged().length;
    return `${count} unchanged ${this.noun()}${count === 1 ? '' : 's'}`;
  });
}
