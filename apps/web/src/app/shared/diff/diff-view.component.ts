import {
  Component,
  computed,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import type { PatchFile, Side } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { CoveringPlace } from './diff-marks';
import { DiffLinesComponent, type LinePick } from './diff-lines.component';
import { unifiedRows, type DiffMark, type FileContents } from './diff-rows';
import { diffItems, type SideTokens } from './diff-view-model';
import { highlightLines } from './highlight';
import { toggled } from './toggled';

export type { LinePick } from './diff-lines.component';

/** One side's text for colouring: the whole file when the bundle holds it, else the diff's lines in place. */
const sideText = (
  content: readonly string[] | undefined,
  file: PatchFile,
  side: Side,
): string => {
  if (content !== undefined) return content.join('\n');
  const lines: string[] = [];
  for (const hunk of file.hunks)
    for (const line of hunk.lines) {
      const n = side === 'new' ? line.newLine : line.oldLine;
      if (n !== undefined) lines[n - 1] = line.text;
    }
  return Array.from(lines, (line) => line ?? '').join('\n');
};

/** Colours both sides of a file (absent where a side is empty or uncoloured). */
const highlightFile = async (
  file: PatchFile,
  contents: FileContents,
): Promise<SideTokens> => {
  const [before, after] = await Promise.all([
    file.change === 'added'
      ? null
      : highlightLines(sideText(contents.before, file, 'old'), file.path),
    file.change === 'deleted'
      ? null
      : highlightLines(sideText(contents.after, file, 'new'), file.path),
  ]);
  return {
    ...(before === null ? {} : { old: before }),
    ...(after === null ? {} : { new: after }),
  };
};

/**
 * One file's diff (add-web D6), unified or split: old and new line numbers (a click picks the line, Shift extends
 * it), syntax colours from highlight.js (lazily), long lines wrapped with a hanging indent, the marked range as one
 * highlighter band, hidden lines that expand from the bundle's files, a gutter bar on lines the bundle refers to
 * (hover or click lists the places), and open threads docked under their line (`THREAD_DOCK`).
 *
 * Comment targets (add-web D9): line rows carry `data-cb-target` (`patch:<path>#L12`, deleted lines `#old-L5`) and
 * `data-cb-label`. Used by the Changes tab, the context pane and the compare page. Pure: the file, its contents and
 * what to mark come in; picks and back-link choices go out.
 *
 * ```html
 * <app-diff-view [file]="file" [contents]="contents" [mark]="{ lines }" mode="split"
 *   [coverage]="coverage" [docked]="docked" (linePick)="…" (reveal)="…" />
 * ```
 */
@Component({
  selector: 'app-diff-view',
  imports: [DiffLinesComponent],
  host: {
    class: 'block',
    role: 'group',
    '[attr.aria-label]': '"Diff of " + file().path',
  },
  template: `
    <app-diff-lines
      [items]="items()"
      [resetKey]="file().path"
      (linePick)="linePick.emit($event)"
      (reveal)="reveal.emit($event)"
      (expand)="expand($event)"
      (dockToggle)="toggleDock($event)"
    />
  `,
})
export class DiffViewComponent {
  readonly file = input.required<PatchFile>();
  /** The file before and after, split into lines, when the bundle holds them (hidden lines, colours). */
  readonly contents = input<FileContents>({});
  readonly mode = input<'unified' | 'split'>('unified');
  /** What to mark with the highlighter: the open reference's lines or hunk. */
  readonly mark = input<DiffMark>(null);
  /** The places that refer to each line (`lineCoverage`). */
  readonly coverage = input<ReadonlyMap<string, readonly CoveringPlace[]>>(
    new Map(),
  );
  /** Open threads by where they dock (`dockedThreads`). */
  readonly docked = input<ReadonlyMap<string, readonly Thread[]>>(new Map());

  /** A line number was clicked. */
  readonly linePick = output<LinePick>();
  /** A place from a gutter bar's list was chosen: go back there. */
  readonly reveal = output<string>();

  /** The gaps the reader expanded; cleared when the file changes. */
  readonly #expanded = linkedSignal<PatchFile, ReadonlySet<string>>({
    source: this.file,
    computation: () => new Set(),
  });
  /** The docks folded with their pin. */
  readonly #folded = signal<ReadonlySet<string>>(new Set());

  readonly #highlight = resource({
    params: () => ({ file: this.file(), contents: this.contents() }),
    loader: ({ params }) => highlightFile(params.file, params.contents),
  });

  readonly #rows = computed(() =>
    unifiedRows(this.file(), this.contents(), this.#expanded()),
  );

  readonly items = computed(() =>
    diffItems({
      file: this.file(),
      rows: this.#rows(),
      mode: this.mode(),
      mark: this.mark(),
      tokens: this.#highlight.hasValue() ? this.#highlight.value() : {},
      coverage: this.coverage(),
      docked: this.docked(),
      folded: this.#folded(),
    }),
  );

  expand(key: string): void {
    this.#expanded.update((keys) => toggled(keys, key, true));
  }

  toggleDock(dock: string): void {
    this.#folded.update((keys) => toggled(keys, dock));
  }
}
