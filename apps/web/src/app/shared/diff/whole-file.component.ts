import {
  Component,
  computed,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import type { LineRange, Side } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { CoveringPlace } from './diff-marks';
import { DiffLinesComponent, type LinePick } from './diff-lines.component';
import { wholeFileItems } from './diff-view-model';
import { highlightLines } from './highlight';
import { toggled } from './toggled';

/**
 * A whole file (add-web D6, `code:` references and "View whole file"): the content after the change (or before it
 * for the old side) with its line numbers, the lines the diff changed in the diff's colours, the marked range
 * highlighted, back-link bars, and threads docked under their line. Comment targets are `code:<path>#L12`.
 * Pure: the lines come in, picks and back-link choices go out.
 */
@Component({
  selector: 'app-whole-file',
  imports: [DiffLinesComponent],
  host: {
    class: 'block',
    role: 'group',
    '[attr.aria-label]': '"The whole file " + path()',
  },
  template: `
    <app-diff-lines
      [items]="items()"
      [resetKey]="path() + ':' + side()"
      (linePick)="linePick.emit($event)"
      (reveal)="reveal.emit($event)"
      (dockToggle)="toggleDock($event)"
    />
  `,
})
export class WholeFileComponent {
  readonly path = input.required<string>();
  readonly lines = input.required<readonly string[]>();
  readonly side = input<Side>('new');
  /** The lines of this side the diff changed (`changedLines`). */
  readonly changed = input<ReadonlySet<number>>(new Set());
  readonly mark = input<LineRange | null>(null);
  readonly coverage = input<ReadonlyMap<string, readonly CoveringPlace[]>>(
    new Map(),
  );
  readonly docked = input<ReadonlyMap<string, readonly Thread[]>>(new Map());

  readonly linePick = output<LinePick>();
  readonly reveal = output<string>();

  readonly #folded = signal<ReadonlySet<string>>(new Set());

  readonly #highlight = resource({
    params: () => ({ path: this.path(), lines: this.lines() }),
    loader: ({ params }) =>
      highlightLines(params.lines.join('\n'), params.path),
  });

  readonly items = computed(() =>
    wholeFileItems({
      path: this.path(),
      lines: this.lines(),
      side: this.side(),
      changed: this.changed(),
      mark: this.mark(),
      tokens: this.#highlight.hasValue()
        ? (this.#highlight.value() ?? undefined)
        : undefined,
      coverage: this.coverage(),
      docked: this.docked(),
      folded: this.#folded(),
    }),
  );

  toggleDock(dock: string): void {
    this.#folded.update((keys) => toggled(keys, dock));
  }
}
