import { Component, computed, input, output } from '@angular/core';
import {
  backlinksOf,
  findTouchedFile,
  formatReference,
  type Reference,
  type Side,
  type VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { fileLoad, type LoadedFiles } from '../../data/file-parts.store';
import type { PaneContentOutputs } from '../pane/pane-content';
import {
  changedLines,
  contextFileOf,
  dockedThreads,
  lineCoverage,
  type ShownFile,
} from './diff-marks';
import { extendRange, linesReference, splitLines } from './diff-rows';
import type { LinePick } from './diff-lines.component';
import { FileFactsComponent } from './file-facts.component';
import { FileLoadingComponent } from './file-loading.component';
import { followMark } from './scroll-into-view';
import { WholeFileComponent } from './whole-file.component';

/**
 * The context pane's body for `code:` references (add-web D6): the whole file after the change (before it for
 * `old-` ranges) with line numbers, the changed lines marked, the referenced range highlighted and scrolled into
 * view, back-link bars and docked threads. A line number opens that line here (Shift extends the open range).
 * A file the story refers to that the change does not touch (a context file, add-plan-phase D6) opens whole the
 * same way, without change marks, its facts saying it is unchanged; its lines are `code:` ranges on the new side.
 * The content shows once the file's parts have arrived, a loading line until then (lean-version-index D7).
 */
@Component({
  selector: 'app-code-pane',
  imports: [FileFactsComponent, FileLoadingComponent, WholeFileComponent],
  host: { class: 'block' },
  template: `
    @if (shownFile(); as shown) {
      <app-file-facts
        [file]="patchFile() ?? null"
        [references]="referenceCount()"
      />
      @if (lines(); as content) {
        <app-whole-file
          [path]="path()"
          [lines]="content"
          [side]="side()"
          [changed]="changed()"
          [mark]="mark()"
          [coverage]="coverage()"
          [docked]="docked()"
          (linePick)="pickLine($event)"
          (reveal)="reveal.emit($event)"
        />
      } @else if (bundled()) {
        <app-file-loading [state]="load()" what="file" />
      } @else {
        <p class="m-0 px-4 pb-4 text-note text-mist">
          The bundle does not hold this file
          {{ side() === 'new' ? 'after' : 'before' }} the change{{
            patchFile()?.binary ? ': it is binary' : ''
          }}.
        </p>
      }
    } @else {
      <p class="m-0 px-4 py-3 text-note text-mist">
        This file is not part of this version's changes.
      </p>
    }
  `,
})
export class CodePaneComponent {
  readonly reference = input.required<string>();
  readonly parsed = input.required<Reference>();
  readonly index = input.required<VersionIndex>();
  readonly files = input.required<LoadedFiles>();
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly threads = input.required<readonly Thread[]>();

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly reveal = output<string>();

  /** The path the reference names (a renamed file's old path for an `old-` range). */
  readonly #refPath = computed(() => {
    const parsed = this.parsed();
    return parsed.kind === 'code' ? parsed.path : '';
  });
  /** The touched file the reference names, if the patch touches it. */
  readonly patchFile = computed(() =>
    this.parsed().kind === 'code'
      ? findTouchedFile(this.index(), this.#refPath())
      : undefined,
  );
  /** The file's path: a touched file's after the change, or the context file's. */
  readonly path = computed(() => this.patchFile()?.path ?? this.#refPath());
  /** The file shown: the touched file, else the context file of that path, else none. */
  readonly shownFile = computed<ShownFile | undefined>(
    () =>
      this.patchFile() ??
      (this.parsed().kind === 'code'
        ? contextFileOf(this.index(), this.#refPath())
        : undefined),
  );
  /** The referenced range; a context file's on the new side, whichever side the reference names (D4). */
  readonly mark = computed(() => {
    const parsed = this.parsed();
    if (parsed.kind !== 'code' || parsed.lines === undefined) return null;
    return this.patchFile() === undefined
      ? { ...parsed.lines, side: 'new' as const }
      : parsed.lines;
  });
  readonly side = computed<Side>(() => this.mark()?.side ?? 'new');
  /** Whether the bundle holds the side shown (a context file's one side always). */
  readonly bundled = computed(() => {
    const shown = this.shownFile();
    return (
      shown !== undefined &&
      ('context' in shown || shown.lines[this.side()] !== undefined)
    );
  });
  readonly load = computed(() => fileLoad(this.files(), this.path()));
  readonly lines = computed(() => {
    const shown = this.shownFile();
    if (shown === undefined || !this.bundled()) return null;
    const contents = this.files().parts(this.path())?.contents;
    const text = 'context' in shown ? contents?.new : contents?.[this.side()];
    return text === undefined ? null : splitLines(text);
  });
  readonly changed = computed(() => {
    const file = this.patchFile();
    return file === undefined
      ? new Set<number>()
      : changedLines(file, this.side());
  });
  readonly coverage = computed(() => {
    const shown = this.shownFile();
    return shown === undefined ? new Map() : lineCoverage(this.index(), shown);
  });
  readonly docked = computed(() => {
    const shown = this.shownFile();
    return shown === undefined
      ? new Map()
      : dockedThreads(this.index(), this.threads(), shown, 'code', true);
  });
  readonly referenceCount = computed(() =>
    this.shownFile() === undefined
      ? 0
      : backlinksOf(
          this.index(),
          formatReference({ kind: 'code', path: this.path() }),
        ).length,
  );

  constructor() {
    followMark(
      this.reference,
      computed(() => this.mark() !== null),
    );
  }

  pickLine(pick: LinePick): void {
    if (this.shownFile() === undefined) return;
    const open = this.mark();
    const range =
      pick.event.shiftKey && open !== null
        ? extendRange({ side: open.side, line: open.first }, pick)
        : { side: pick.side, first: pick.line, last: pick.line };
    this.openReference.emit({
      ref: linesReference('code', this.path(), range),
      event: pick.event,
    });
  }
}
