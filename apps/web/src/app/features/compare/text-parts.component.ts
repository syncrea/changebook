import { Component, computed, input, signal } from '@angular/core';

import { IconComponent } from '../../shared/icon.component';
import type { TextPart } from './compare-view';
import { TextPiecesComponent } from './text-pieces.component';

/** What one block of the text is called: a walkthrough paragraph, or a line of an OpenSpec document. */
export type TextUnit = 'paragraph' | 'line';

/**
 * A text compared (a walkthrough step, an OpenSpec document): changed blocks with their words marked, added and
 * removed blocks on the diff fills, and every unchanged run folded behind a button that opens it (D10). The text
 * is the bundle's Markdown as written, with its inline code and links (never as HTML).
 */
@Component({
  selector: 'app-text-parts',
  imports: [IconComponent, TextPiecesComponent],
  host: { class: 'flex flex-col gap-2' },
  template: `
    @for (row of rows(); track $index) {
      @switch (row.part.kind) {
        @case ('same') {
          @if (row.open) {
            @for (block of row.blocks; track $index) {
              <p class="m-0 px-3 text-graphite">
                <app-text-pieces [pieces]="block" />
              </p>
            }
          }
          <button
            type="button"
            class="-ml-0.5 inline-flex items-center gap-1.5 self-start rounded-small border-0 bg-transparent px-1.5 py-0.5 text-label text-mist hover:bg-wash hover:text-ink"
            [attr.aria-expanded]="row.open"
            (click)="toggle($index)"
          >
            <app-icon [name]="row.open ? 'up' : 'down'" class="size-3.5" />{{
              row.fold
            }}
          </button>
        }
        @case ('changed') {
          <p
            class="m-0 rounded-control border border-hairline px-3 py-2 whitespace-pre-wrap text-ink"
          >
            <span class="sr-only">Changed {{ unit() }}: </span>
            @for (run of row.words; track $index) {
              @switch (run.op) {
                @case ('added') {
                  <ins
                    class="rounded-key bg-add-num text-add-text no-underline"
                    >{{ run.text }}</ins
                  >
                }
                @case ('removed') {
                  <del
                    class="rounded-key bg-del-num text-del-text decoration-del-text/60"
                    >{{ run.text }}</del
                  >
                }
                @default {
                  <span>{{ run.text }}</span>
                }
              }
            }
          </p>
        }
        @case ('added') {
          <div class="rounded-control bg-add px-3 py-2">
            <span class="block text-caption font-medium text-add-text">{{
              newWord()
            }}</span>
            <p class="m-0 text-ink">
              <app-text-pieces [pieces]="row.pieces" />
            </p>
          </div>
        }
        @case ('removed') {
          <div class="rounded-control bg-del px-3 py-2">
            <span class="block text-caption font-medium text-del-text">{{
              goneWord()
            }}</span>
            <p class="m-0 text-del-text line-through decoration-del-text/40">
              <app-text-pieces [pieces]="row.pieces" />
            </p>
          </div>
        }
      }
    }
  `,
})
export class TextPartsComponent {
  readonly parts = input.required<readonly TextPart[]>();
  readonly unit = input<TextUnit>('paragraph');

  /** The unchanged runs the reader opened, by their position. */
  readonly unfolded = signal<ReadonlySet<number>>(new Set());

  readonly rows = computed(() => {
    const unit = this.unit();
    return this.parts().map((part, at) => {
      const open = this.unfolded().has(at);
      const count = part.kind === 'same' ? part.blocks.length : 0;
      return {
        part,
        open,
        blocks: part.kind === 'same' ? part.blocks : [],
        words: part.kind === 'changed' ? part.words : [],
        pieces:
          part.kind === 'added' || part.kind === 'removed' ? part.pieces : [],
        fold: `${open ? 'Fold' : 'Show'} ${count} unchanged ${unit}${count === 1 ? '' : 's'}`,
      };
    });
  });

  readonly newWord = computed(() =>
    this.unit() === 'line' ? 'New line' : 'New paragraph',
  );
  readonly goneWord = computed(() =>
    this.unit() === 'line' ? 'Line removed' : 'Paragraph removed',
  );

  toggle(at: number): void {
    this.unfolded.update((open) => {
      const next = new Set(open);
      if (next.has(at)) next.delete(at);
      else next.add(at);
      return next;
    });
  }
}
