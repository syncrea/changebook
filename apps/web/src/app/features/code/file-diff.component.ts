import { Component, computed, input, output } from '@angular/core';
import {
  formatReference,
  type FilePart,
  type FileSummary,
  type LineRange,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { FileLoad } from '../../data/file-parts.store';
import { ButtonDirective } from '../../shared/button.directive';
import {
  changedLines,
  contentsOf,
  type CoveringPlace,
} from '../../shared/diff/diff-marks';
import type { DiffMark } from '../../shared/diff/diff-rows';
import { DiffViewComponent } from '../../shared/diff/diff-view.component';
import type { LinePick } from '../../shared/diff/diff-lines.component';
import { referencedText } from '../../shared/diff/file-facts.component';
import { FileLoadingComponent } from '../../shared/diff/file-loading.component';
import { plural } from '../../shared/diff/diff-view-model';
import { WholeFileComponent } from '../../shared/diff/whole-file.component';
import { IconComponent } from '../../shared/icon.component';
import { LARGE_DIFF } from './changes';
import { CHANGE_ICONS, CHANGE_TONES } from './file-tree-row.component';
import { OnRenderDirective } from './on-render.directive';

/**
 * One file in the Changes tab (add-web D6, lean-version-index D6): a sticky header from the file's summary (fold,
 * kind, path and old path, counts, open threads, "referenced in N places", View whole file, Copy reference) over its
 * diff or its whole file. The header is the comment target of the whole file (`patch:<path>`).
 *
 * An open body renders when it comes near the screen (`@defer on viewport`), or at once when `show` is set (going
 * to the file); until then a box of the estimated height holds its place. Once rendered it asks for the file's
 * parts (`needed`) and shows a loading line in a box of that height until they arrive; the line sticks under the
 * file's header (44 px, two rows of 75 px on phones), so a view that lands in the middle of the box still says what
 * it waits for. A rendered body never goes back to its placeholder, so it keeps its state when it scrolls away; the
 * browser skips painting it off screen (`content-visibility: auto`) and remembers its real height.
 */
@Component({
  selector: 'app-file-diff',
  imports: [
    ButtonDirective,
    DiffViewComponent,
    FileLoadingComponent,
    IconComponent,
    OnRenderDirective,
    WholeFileComponent,
  ],
  host: {
    class: 'sheet block overflow-clip',
    '[attr.data-file]': 'file().path',
  },
  template: `
    <header
      class="sticky top-bar z-10 flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 bg-paper py-1.5 pr-2 pl-1.5"
      [class.border-b]="!collapsed()"
      [class.border-seam]="!collapsed()"
      [attr.data-cb-target]="fileTarget()"
      [attr.data-cb-label]="'File · ' + file().path"
    >
      <button
        type="button"
        appButton
        size="icon-sm"
        variant="ghost"
        [attr.aria-expanded]="!collapsed()"
        [attr.aria-label]="
          (collapsed() ? 'Show ' : 'Hide ') + 'the diff of ' + file().path
        "
        (click)="foldToggle.emit()"
      >
        <app-icon
          name="expand"
          class="transition-transform duration-(--app-press) ease-app"
          [class.rotate-90]="!collapsed()"
        />
      </button>
      <span class="flex min-w-0 flex-1 items-center gap-2 max-phone:min-w-4/5">
        <app-icon
          [name]="icons[file().change]"
          class="size-3.5"
          [class]="tones[file().change]"
        />
        <span
          class="min-w-0 truncate font-mono text-address font-strong text-ink"
        >
          @if (file().oldPath; as oldPath) {
            <span class="font-normal text-mist">{{ oldPath }} → </span>
          }
          {{ file().path }}
        </span>
      </span>
      <span
        class="flex shrink-0 items-center gap-3 text-label text-mist max-phone:pl-8.5"
      >
        <span class="font-mono tabular-nums">
          @if (file().added > 0) {
            <span class="text-add-text">+{{ file().added }}</span>
          }
          @if (file().deleted > 0) {
            <span class="text-del-text"> −{{ file().deleted }}</span>
          }
        </span>
        @if (openThreads() > 0) {
          <span
            class="inline-flex items-center gap-1 font-strong text-pencil-text"
          >
            <span class="size-1.5 rounded-full bg-pencil"></span
            >{{ threadsText() }}
          </span>
        }
        @if (referenced()) {
          <span class="max-phone:hidden">{{ referenced() }}</span>
        }
        @if (!file().binary && hasWhole()) {
          <button
            type="button"
            appButton
            size="sm"
            variant="ghost"
            (click)="viewChange.emit(view() === 'patch' ? 'code' : 'patch')"
          >
            <app-icon
              [name]="view() === 'patch' ? 'code' : 'diff'"
              class="size-3.5"
            />
            <span class="max-phone:hidden">{{
              view() === 'patch' ? 'View whole file' : 'View diff'
            }}</span>
          </button>
        }
        <button
          type="button"
          appButton
          size="icon-sm"
          variant="ghost"
          [title]="'Copy ' + copyTarget()"
          aria-label="Copy reference"
          (click)="copyReference.emit(copyTarget())"
        >
          <app-icon name="copy" />
        </button>
      </span>
    </header>
    @if (!collapsed()) {
      @if (file().binary) {
        <p class="m-0 px-4 py-3 text-note text-mist" data-file-body>
          A binary file: the bundle holds no text to show.
        </p>
      } @else if (view() === 'patch' && file().hunks.length === 0) {
        <p class="m-0 px-4 py-3 text-note text-mist" data-file-body>
          No lines changed: only the file's name or mode.
        </p>
      } @else {
        @defer (
          on viewport({ rootMargin: '800px' });
          prefetch on idle;
          when show()
        ) {
          <ng-container appOnRender (appOnRender)="needed.emit()" />
          @if (part() === undefined) {
            <div data-file-loading [style.min-height.px]="estimate()">
              <app-file-loading
                class="sticky top-bar-11 max-phone:top-bar-19"
                [state]="load()"
                [what]="loadingWhat()"
              />
            </div>
          } @else if (view() === 'code' && wholeLines(); as lines) {
            <app-whole-file
              class="[content-visibility:auto]"
              data-file-body
              [style.contain-intrinsic-size]="intrinsicSize()"
              [path]="file().path"
              [lines]="lines"
              [side]="wholeSide()"
              [changed]="changed()"
              [mark]="wholeMark()"
              [coverage]="coverage()"
              [docked]="codeThreads()"
              (linePick)="linePick.emit($event)"
              (reveal)="reveal.emit($event)"
            />
          } @else if (diff(); as d) {
            <app-diff-view
              class="[content-visibility:auto]"
              data-file-body
              [style.contain-intrinsic-size]="intrinsicSize()"
              [file]="d"
              [contents]="contents()"
              [mode]="mode()"
              [mark]="mark()"
              [coverage]="coverage()"
              [docked]="patchThreads()"
              (linePick)="linePick.emit($event)"
              (reveal)="reveal.emit($event)"
            />
          } @else {
            <p class="m-0 px-4 py-3 text-note text-mist" data-file-body>
              No lines changed: only the file's name or mode.
            </p>
          }
        } @placeholder {
          <div [style.height.px]="estimate()"></div>
        } @loading {
          <div [style.height.px]="estimate()">
            <app-file-loading
              class="sticky top-bar-11 max-phone:top-bar-19"
              state="loading"
              [what]="loadingWhat()"
            />
          </div>
        }
      }
    } @else if (large()) {
      <button
        type="button"
        class="block w-full border-0 border-t border-seam bg-wash px-4 py-2.5 text-left text-note text-graphite hover:bg-quiet"
        (click)="foldToggle.emit()"
      >
        A large diff of {{ file().rows }} lines, folded. Show it
      </button>
    }
  `,
})
export class FileDiffComponent {
  /** The file's summary: everything the header shows. */
  readonly file = input.required<FileSummary>();
  /** The file's diff and contents, once loaded. */
  readonly part = input<FilePart | undefined>(undefined);
  /** Where the loading of {@link part} stands. */
  readonly load = input<FileLoad>('loading');
  /** Render the body now, wherever it is (going to the file or a line in it). */
  readonly show = input(false);
  /** The body's estimated height in px (`estimatedHeight`). */
  readonly estimate = input(0);
  readonly collapsed = input(false);
  /** The diff, or the whole file. */
  readonly view = input<'patch' | 'code'>('patch');
  readonly mode = input<'unified' | 'split'>('unified');
  /** What the selection or `?at=` marks in this file. */
  readonly mark = input<DiffMark>(null);
  /** The reference "Copy reference" copies: the selected lines, or the file. */
  readonly copyTarget = input.required<string>();
  readonly coverage = input<ReadonlyMap<string, readonly CoveringPlace[]>>(
    new Map(),
  );
  readonly patchThreads = input<ReadonlyMap<string, readonly Thread[]>>(
    new Map(),
  );
  readonly codeThreads = input<ReadonlyMap<string, readonly Thread[]>>(
    new Map(),
  );
  readonly references = input(0);
  readonly openThreads = input(0);

  readonly foldToggle = output();
  readonly viewChange = output<'patch' | 'code'>();
  readonly copyReference = output<string>();
  readonly linePick = output<LinePick>();
  readonly reveal = output<string>();
  /** The body came near the screen (or was asked for): its parts are needed. */
  readonly needed = output();

  readonly icons = CHANGE_ICONS;
  readonly tones = CHANGE_TONES;

  readonly fileTarget = computed(() =>
    formatReference({ kind: 'patch', path: this.file().path }),
  );
  readonly large = computed(() => this.file().rows > LARGE_DIFF);
  readonly diff = computed(() => this.part()?.diff);
  readonly contents = computed(() => contentsOf(this.part()));
  readonly intrinsicSize = computed(() => `auto ${this.estimate()}px`);
  readonly loadingWhat = computed(() =>
    this.view() === 'code' ? 'file' : 'diff',
  );
  readonly changed = computed(() =>
    changedLines(this.file(), this.wholeSide()),
  );
  readonly referenced = computed(() => referencedText(this.references()));
  readonly threadsText = computed(
    () => `${plural(this.openThreads(), 'open thread')}`,
  );
  readonly wholeMark = computed<LineRange | null>(() => {
    const mark = this.mark();
    return mark !== null && 'lines' in mark ? mark.lines : null;
  });
  readonly wholeSide = computed<'new' | 'old'>(() =>
    this.file().change === 'deleted'
      ? 'old'
      : (this.wholeMark()?.side ?? 'new'),
  );
  readonly wholeLines = computed(() =>
    this.wholeSide() === 'new' ? this.contents().after : this.contents().before,
  );
  readonly hasWhole = computed(
    () =>
      this.file().lines.new !== undefined ||
      this.file().lines.old !== undefined,
  );
}
