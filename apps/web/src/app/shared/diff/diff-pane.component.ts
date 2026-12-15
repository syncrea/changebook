import { Component, computed, input, output } from '@angular/core';
import {
  backlinksOf,
  findTouchedFile,
  formatReference,
  type Reference,
  type VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { fileLoad, type LoadedFiles } from '../../data/file-parts.store';
import type { PaneContentOutputs } from '../pane/pane-content';
import { contentsOf, dockedThreads, lineCoverage, markOf } from './diff-marks';
import { extendRange, linesReference } from './diff-rows';
import { DiffViewComponent, type LinePick } from './diff-view.component';
import { FileFactsComponent } from './file-facts.component';
import { FileLoadingComponent } from './file-loading.component';
import { followMark } from './scroll-into-view';

/**
 * The context pane's body for `patch:` references (add-web D3, D6): the file's facts, then its unified diff with
 * the referenced lines or hunk highlighted and scrolled into view, back-link bars, and open threads docked under
 * their line. A line number opens that line here (Shift extends the open range, Ctrl/Cmd opens it in Changes).
 * The facts come from the file's summary; the diff shows once the file's parts have arrived, a loading line until
 * then (lean-version-index D7).
 */
@Component({
  selector: 'app-diff-pane',
  imports: [DiffViewComponent, FileFactsComponent, FileLoadingComponent],
  host: { class: 'block' },
  template: `
    @if (file(); as f) {
      <app-file-facts [file]="f" [references]="referenceCount()" />
      @if (f.binary) {
        <p class="m-0 px-4 pb-4 text-note text-mist">
          A binary file: the bundle holds no text to show.
        </p>
      } @else if (f.hunks.length === 0) {
        <p class="m-0 px-4 pb-4 text-note text-mist">
          No lines changed: only the file's name or mode.
        </p>
      } @else if (diff(); as d) {
        <app-diff-view
          [file]="d"
          [contents]="contents()"
          [mark]="mark()"
          [coverage]="coverage()"
          [docked]="docked()"
          (linePick)="pickLine($event)"
          (reveal)="reveal.emit($event)"
        />
      } @else {
        <app-file-loading [state]="load()" />
      }
    } @else {
      <p class="m-0 px-4 py-3 text-note text-mist">
        This file is not part of this version's changes.
      </p>
    }
  `,
})
export class DiffPaneComponent {
  readonly reference = input.required<string>();
  readonly parsed = input.required<Reference>();
  readonly index = input.required<VersionIndex>();
  readonly files = input.required<LoadedFiles>();
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly threads = input.required<readonly Thread[]>();

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly reveal = output<string>();

  /** The touched file's summary. */
  readonly file = computed(() => {
    const parsed = this.parsed();
    return parsed.kind === 'patch'
      ? findTouchedFile(this.index(), parsed.path)
      : undefined;
  });
  readonly #part = computed(() => {
    const file = this.file();
    return file === undefined ? undefined : this.files().parts(file.path);
  });
  readonly load = computed(() =>
    fileLoad(this.files(), this.file()?.path ?? ''),
  );
  readonly diff = computed(() => this.#part()?.diff);
  readonly contents = computed(() => contentsOf(this.#part()));
  readonly mark = computed(() => markOf(this.parsed()));
  readonly coverage = computed(() => {
    const file = this.file();
    return file === undefined ? new Map() : lineCoverage(this.index(), file);
  });
  readonly docked = computed(() => {
    const file = this.file();
    return file === undefined
      ? new Map()
      : dockedThreads(this.index(), this.threads(), file, 'patch', true);
  });
  readonly referenceCount = computed(() => {
    const file = this.file();
    return file === undefined
      ? 0
      : backlinksOf(
          this.index(),
          formatReference({ kind: 'patch', path: file.path }),
        ).length;
  });

  constructor() {
    followMark(
      this.reference,
      computed(() => this.mark() !== null),
    );
  }

  pickLine(pick: LinePick): void {
    const file = this.file();
    if (file === undefined) return;
    const parsed = this.parsed();
    const open =
      parsed.kind === 'patch' && parsed.lines !== undefined
        ? { side: parsed.lines.side, line: parsed.lines.first }
        : undefined;
    const range =
      pick.event.shiftKey && open !== undefined
        ? extendRange(open, pick)
        : { side: pick.side, first: pick.line, last: pick.line };
    this.openReference.emit({
      ref: linesReference('patch', file.path, range),
      event: pick.event,
    });
  }
}
