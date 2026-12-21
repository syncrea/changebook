import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

import {
  renderMarkdown,
  trustHtml,
  type MarkdownOptions,
} from '../render-markdown';
import { WalkDiagramComponent } from './walk-diagram.component';
import type { BlockView } from './walk-view';

/** The space around a block by its kind: figures and code breathe more than paragraphs. */
const SPACING: Partial<Record<BlockView['kind'], string>> = {
  diagram: 'my-5.5',
  code: 'my-4.5',
  image: 'my-5.5',
  table: 'my-4.5',
};

/**
 * One block of the walkthrough (add-web D4): the wrapper the app makes (`data-cb-target="walk:<step>/<n>"`, a
 * comment target), with the block's Markdown rendered on its own (its list items are targets `<block>~<path>`, its
 * table rows `<block>~r<n>`, its options a decision slot), or its diagram.
 */
@Component({
  selector: 'app-walk-block',
  imports: [WalkDiagramComponent],
  host: {
    class: 'block scroll-mt-bar-16 rounded-small',
    '[class]': 'spacing()',
    '[attr.data-cb-target]': 'block().target',
    '[attr.data-cb-label]': 'block().label',
  },
  template: `
    @if (block().diagram; as diagram) {
      <app-walk-diagram
        [diagram]="diagram"
        [place]="block().target"
        [links]="block().links"
        [name]="block().label"
      />
    } @else {
      <div [innerHTML]="html()"></div>
    }
  `,
})
export class WalkBlockComponent {
  readonly #sanitizer = inject(DomSanitizer);

  readonly block = input.required<BlockView>();
  /** How images and references render (the version's asset route, which references resolve). */
  readonly options = input<MarkdownOptions>({});

  readonly spacing = computed(() => SPACING[this.block().kind] ?? 'mb-4');
  readonly html = computed(() =>
    this.block().diagram === undefined
      ? trustHtml(
          this.#sanitizer,
          renderMarkdown(this.block().raw, {
            ...this.options(),
            target: this.block().target,
            ...(this.block().options === undefined
              ? {}
              : { decision: this.block().options }),
          }),
        )
      : null,
  );
}
