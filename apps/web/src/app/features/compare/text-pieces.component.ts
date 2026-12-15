import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { TextPiece } from './compare-view';

/** A note or a reply as text, inline code and links, without HTML (D8): references link into the change view. */
@Component({
  selector: 'app-text-pieces',
  imports: [RouterLink],
  host: { class: 'whitespace-pre-wrap' },
  template: `
    @for (piece of pieces(); track $index) {
      @switch (piece.kind) {
        @case ('code') {
          <code
            class="rounded-key bg-inset px-0.5 py-px font-mono text-code text-ink"
            >{{ piece.text }}</code
          >
        }
        @case ('ref') {
          <a
            [routerLink]="piece.link.commands"
            [queryParams]="piece.link.queryParams"
            class="font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink"
            >{{ piece.text }}</a
          >
        }
        @case ('url') {
          <a
            [href]="piece.href"
            target="_blank"
            rel="noopener noreferrer"
            class="font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink"
            >{{ piece.text }}</a
          >
        }
        @default {
          <span>{{ piece.text }}</span>
        }
      }
    }
  `,
})
export class TextPiecesComponent {
  readonly pieces = input.required<readonly TextPiece[]>();
}
