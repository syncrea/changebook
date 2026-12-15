import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { Side } from '@changebook/format';

import { PIN_TONES } from '../comments/pin-tone';
import { IconComponent } from '../icon.component';
import { CodeLineDirective } from './code-line.directive';
import {
  chunkHeight,
  chunksOf,
  type DiffItem,
  type LineCell,
} from './diff-view-model';
import { THREAD_DOCK } from './thread-dock';

/** A click on a line number: the line, and the event (Shift extends a range, Ctrl/Cmd opens the tab). */
export interface LinePick {
  readonly side: Side;
  readonly line: number;
  readonly event: MouseEvent;
}

/** Items per chunk: each chunk renders in its own frame and skips layout while off screen. */
const CHUNK = 150;

/** Old and new numbers, the sign, the code (DESIGN.md: a 40 px number gutter; 30 px on phones). */
const UNIFIED_GRID =
  'grid-cols-[--spacing(10)_--spacing(10)_--spacing(4)_minmax(0,1fr)] max-phone:grid-cols-[--spacing(7.5)_--spacing(7.5)_--spacing(4)_minmax(0,1fr)]';
/** One number, the sign, the code: a side of a split diff, or a whole file. */
const SINGLE_GRID =
  'grid-cols-[--spacing(10)_--spacing(4)_minmax(0,1fr)] max-phone:grid-cols-[--spacing(7.5)_--spacing(4)_minmax(0,1fr)]';

const NUMBER =
  'relative px-1.5 text-right tabular-nums select-none hover:text-ink hover:underline max-phone:px-0.5';

/**
 * Renders the rows of a diff or a whole file (`DiffItem`s): hunk headers, expandable gaps, lines with their numbers,
 * sign and code (hanging indent, colours), split pairs, back-link bars with their list, pins, and the docking rows.
 * Long lists render chunk by chunk, one per frame, starting with the chunks up to the marked range, and chunks off
 * screen skip layout (`content-visibility`), so a 2 000-line diff stays smooth.
 * Lines inside the marked range (the highlighter band) carry `data-marked`.
 *
 * Comment targets (add-web D9): every line row carries `data-cb-target` and `data-cb-label`; a split pair carries
 * them per side. Docking slots: rows with `data-cb-dock="<target>"` render the `THREAD_DOCK` component with the
 * inputs `threads` and `target`; the line's pin (`data-cb-pin`) asks to fold or unfold it (`dockToggle`).
 */
@Component({
  selector: 'app-diff-lines',
  imports: [
    CodeLineDirective,
    IconComponent,
    NgComponentOutlet,
    NgTemplateOutlet,
  ],
  host: {
    class:
      'block font-mono text-code [font-variant-ligatures:none] [tab-size:2] max-phone:text-caption',
    '(click)': 'pick($event)',
  },
  template: `
    @for (chunk of shownChunks(); track $index) {
      <div
        class="[content-visibility:auto]"
        [style.contain-intrinsic-size]="'auto ' + chunkHeight(chunk) + 'px'"
      >
        @for (item of chunk; track item.key) {
          @switch (item.type) {
            @case ('hunk') {
              <div
                class="bg-hunk px-2 py-1 text-caption text-hunk-text wrap-anywhere"
              >
                {{ item.header }}
              </div>
            }
            @case ('gap') {
              @if (item.expandable) {
                <button
                  type="button"
                  class="flex w-full items-center gap-2 border-0 bg-wash px-2 py-1 text-left font-sans text-caption text-hunk-text transition-[background-color] duration-(--app-press) ease-app hover:bg-quiet"
                  (click)="expand.emit(item.key)"
                >
                  <app-icon name="unfold" class="size-3.5" />{{ item.text }}
                </button>
              } @else {
                <div class="bg-wash px-2 py-1 font-sans text-caption text-mist">
                  {{ item.text }}
                </div>
              }
            }
            @case ('line') {
              <div
                class="relative grid"
                [class]="
                  (item.single ? singleGrid : unifiedGrid) +
                  ' ' +
                  item.cell.classes.row
                "
                [attr.data-cb-target]="item.cell.target"
                [attr.data-cb-label]="item.cell.label"
                [attr.data-mark-first]="item.cell.markFirst ? '' : null"
                [attr.data-marked]="item.cell.marked ? '' : null"
              >
                <ng-container
                  [ngTemplateOutlet]="cells"
                  [ngTemplateOutletContext]="{
                    $implicit: item.cell,
                    cols: item.single ? item.cell.side : 'both',
                  }"
                />
              </div>
            }
            @case ('pair') {
              <div
                class="grid grid-cols-2"
                [attr.data-mark-first]="item.markFirst ? '' : null"
              >
                @if (item.left; as cell) {
                  <div
                    class="relative grid"
                    [class]="singleGrid + ' ' + cell.classes.row"
                    [attr.data-cb-target]="cell.target"
                    [attr.data-cb-label]="cell.label"
                    [attr.data-marked]="cell.marked ? '' : null"
                  >
                    <ng-container
                      [ngTemplateOutlet]="cells"
                      [ngTemplateOutletContext]="{
                        $implicit: cell,
                        cols: 'old',
                      }"
                    />
                  </div>
                } @else {
                  <div class="bg-wash"></div>
                }
                @if (item.right; as cell) {
                  <div
                    class="relative grid border-l border-seam"
                    [class]="singleGrid + ' ' + cell.classes.row"
                    [attr.data-cb-target]="cell.target"
                    [attr.data-cb-label]="cell.label"
                    [attr.data-marked]="cell.marked ? '' : null"
                  >
                    <ng-container
                      [ngTemplateOutlet]="cells"
                      [ngTemplateOutletContext]="{
                        $implicit: cell,
                        cols: 'new',
                      }"
                    />
                  </div>
                } @else {
                  <div class="border-l border-seam bg-wash"></div>
                }
              </div>
            }
            @case ('dock') {
              <div
                class="bg-wash py-2.5 pr-3 pl-14 font-sans text-ui whitespace-normal max-phone:pl-3"
                [attr.data-cb-dock]="item.target"
              >
                <ng-container
                  *ngComponentOutlet="
                    dockComponent;
                    inputs: { threads: item.threads, target: item.target }
                  "
                />
              </div>
            }
          }
        }
      </div>
    }

    <ng-template #cells let-cell let-cols="cols">
      @if (cols !== 'new') {
        <span
          [class]="numberClass + ' ' + cell.classes.oldNum"
          [attr.data-ln]="cell.oldLine === null ? null : 'old:' + cell.oldLine"
          >{{ cell.oldLine }}
          @if (cell.covered) {
            <ng-container
              [ngTemplateOutlet]="bar"
              [ngTemplateOutletContext]="{ $implicit: cell }"
            />
          }
        </span>
      }
      @if (cols !== 'old') {
        <span
          [class]="numberClass + ' ' + cell.classes.newNum"
          [attr.data-ln]="cell.newLine === null ? null : 'new:' + cell.newLine"
          >{{ cell.newLine }}
          @if (cell.covered && cols === 'new') {
            <ng-container
              [ngTemplateOutlet]="bar"
              [ngTemplateOutletContext]="{ $implicit: cell }"
            />
          }
        </span>
      }
      <span
        class="text-center select-none"
        [class]="cell.classes.sign"
        aria-hidden="true"
        [textContent]="cell.sign"
      ></span>
      <span
        class="relative min-w-0 pr-9 pl-[calc(var(--hang)*1ch+--spacing(1.5))] -indent-[calc(var(--hang)*1ch)] whitespace-pre-wrap text-ink wrap-anywhere max-phone:pr-7"
        [class]="cell.classes.code"
        [style.--hang]="cell.hang"
        ><span [appCodeLine]="cell.tokens" [text]="cell.text"></span>
        @if (cell.noNewline) {
          <span class="ml-2 font-sans text-caption text-mist italic"
            >no newline at end</span
          >
        }
        @if (cell.dock) {
          <button
            type="button"
            [class]="pinClassOf(cell)"
            [class.opacity-60]="cell.dockFolded && cell.pinTone !== 'done'"
            [attr.data-cb-pin]="cell.dock"
            [attr.data-cb-tone]="cell.pinTone"
            [attr.aria-label]="cell.pinLabel"
            [attr.aria-expanded]="!cell.dockFolded"
            (click)="dockToggle.emit(cell.dock); $event.stopPropagation()"
          >
            @if (cell.pinTone === 'done') {
              <app-icon name="check" class="size-3" />
            } @else {
              {{ cell.threadCount }}
            }
          </button>
        }
      </span>
    </ng-template>

    <ng-template #bar let-cell>
      <button
        type="button"
        class="absolute inset-y-0 left-0 w-0.75 border-0 bg-gutter p-0 transition-[background-color] duration-(--app-press) ease-app hover:bg-ink focus-visible:bg-ink"
        [attr.aria-label]="cell.coveredLabel"
        [attr.aria-expanded]="openBar() === cell.key"
        (mouseenter)="openBar.set(cell.key)"
        (click)="toggleBar(cell.key); $event.stopPropagation()"
      ></button>
      @if (openBar() === cell.key) {
        <div
          class="absolute top-full left-0 z-20 mt-0.5 w-72 rounded-card border border-hairline bg-paper p-1.5 text-left font-sans text-note font-normal whitespace-normal text-charcoal no-underline shadow-pop motion-safe:animate-pop"
          role="menu"
          [attr.aria-label]="cell.coveredLabel"
          tabindex="-1"
          (mouseleave)="openBar.set(null)"
          (click)="$event.stopPropagation()"
          (keydown.escape)="openBar.set(null)"
        >
          <p class="m-0 px-2 pt-1 pb-1.5 text-caption font-strong text-mist">
            Referenced by
          </p>
          @for (place of cell.covered; track place.place) {
            <button
              type="button"
              role="menuitem"
              class="flex w-full items-center gap-2 rounded-control border-0 bg-transparent px-2 py-1.5 text-left text-note text-charcoal hover:bg-wash focus-visible:bg-wash"
              [title]="place.place"
              (click)="choose(place.place)"
            >
              <app-icon name="walkthrough" class="size-3.5 text-mist" />
              <span class="truncate">{{ place.label }}</span>
            </button>
          }
        </div>
      }
    </ng-template>
  `,
})
export class DiffLinesComponent {
  readonly items = input.required<readonly DiffItem[]>();
  /** What resets the progressive rendering (the file's path): a new file starts from its first chunks. */
  readonly resetKey = input('');

  /** A line number was clicked. */
  readonly linePick = output<LinePick>();
  /** A place from a gutter bar's list was chosen: go back there. */
  readonly reveal = output<string>();
  /** "Show N hidden lines" on a gap (its key). */
  readonly expand = output<string>();
  /** A pin asks to fold or unfold its docked threads (the dock's key). */
  readonly dockToggle = output<string>();

  readonly dockComponent = inject(THREAD_DOCK);
  protected readonly chunkHeight = chunkHeight;
  /** A docked line's pin, in comment mode's tones (dashed for drafts, a check for resolved threads). */
  pinClassOf(cell: LineCell): string {
    return `absolute top-0 right-2 grid size-5 place-items-center rounded-pin p-0 indent-0 font-sans text-key font-semibold ${PIN_TONES[cell.pinTone]}`;
  }
  readonly numberClass = NUMBER;
  readonly unifiedGrid = UNIFIED_GRID;
  readonly singleGrid = SINGLE_GRID;

  /** The line whose back-link list is open. */
  readonly openBar = signal<string | null>(null);

  readonly #chunks = computed(() => chunksOf(this.items(), CHUNK));
  readonly #shown = linkedSignal<string, number>({
    source: this.resetKey,
    computation: () => 0,
  });

  /** The chunks in the page: those up to the marked range at once, then one more per frame. */
  readonly shownChunks = computed(() => {
    const chunks = this.#chunks();
    const marked = chunks.findIndex((chunk) =>
      chunk.some(
        (item) =>
          (item.type === 'line' && item.cell.markLast) ||
          (item.type === 'pair' && item.markFirst),
      ),
    );
    return chunks.slice(0, Math.max(this.#shown(), marked + 2, 2));
  });

  constructor() {
    effect((onCleanup) => {
      const total = this.#chunks().length;
      const shown = this.shownChunks().length;
      if (shown >= total) return;
      const frame = requestAnimationFrame(() =>
        this.#shown.set(untracked(this.shownChunks).length + 1),
      );
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }

  toggleBar(key: string): void {
    this.openBar.update((open) => (open === key ? null : key));
  }

  choose(place: string): void {
    this.openBar.set(null);
    this.reveal.emit(place);
  }

  /** Clicks on line numbers, taken once for all rows instead of a listener per line. */
  pick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const number = target.closest('[data-ln]')?.getAttribute('data-ln');
    if (number === null || number === undefined) return;
    const [side, line] = number.split(':');
    if (side !== 'old' && side !== 'new') return;
    event.preventDefault();
    this.linePick.emit({ side, line: Number(line), event });
  }
}
