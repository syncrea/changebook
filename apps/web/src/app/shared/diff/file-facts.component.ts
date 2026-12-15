import { Component, computed, input } from '@angular/core';
import type { PatchFile } from '@changebook/format';

/** "referenced in 2 places", or nothing for none. */
export const referencedText = (count: number): string =>
  count === 0
    ? ''
    : `referenced in ${count} ${count === 1 ? 'place' : 'places'}`;

/**
 * The facts line of a touched file in the pane (DESIGN.md "Context Pane and Diff", the example's file meta): its
 * kind, the old path of a rename, the added and deleted line counts, and how often the bundle refers to it. Without
 * a file it is a context file's (add-plan-phase D6): "Unchanged · shown because the story refers to it".
 */
@Component({
  selector: 'app-file-facts',
  host: {
    class:
      'flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-label text-mist',
  },
  template: `
    @if (file(); as f) {
      <span class="font-semibold text-graphite">{{ f.change }}</span>
      @if (f.oldPath; as oldPath) {
        <span class="min-w-0 truncate font-mono">from {{ oldPath }}</span>
      }
      <span class="font-mono tabular-nums">
        @if (f.additions > 0) {
          <span class="text-add-text">+{{ f.additions }}</span>
        }
        @if (f.deletions > 0) {
          <span class="text-del-text"> −{{ f.deletions }}</span>
        }
      </span>
    } @else {
      <span class="font-semibold text-graphite">Unchanged</span>
      <span>shown because the story refers to it</span>
    }
    @if (referenced()) {
      <span>{{ referenced() }}</span>
    }
  `,
})
export class FileFactsComponent {
  /** The touched file; null for a context file, which this change does not touch. */
  readonly file = input.required<PatchFile | null>();
  readonly references = input(0);

  readonly referenced = computed(() => referencedText(this.references()));
}
