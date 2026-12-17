import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { formatReference } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { FilePartsStore, fileLoad } from '../../data/file-parts.store';
import { ReferenceService } from '../../data/reference.service';
import { placedTarget, ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { ButtonDirective } from '../../shared/button.directive';
import { FieldDirective } from '../../shared/field.directive';
import { ResizeHandleDirective } from '../../shared/resize-handle.directive';
import {
  dockedThreads,
  lineCoverage,
  type CoveringPlace,
} from '../../shared/diff/diff-marks';
import type { LinePick } from '../../shared/diff/diff-lines.component';
import { extendRange, linesReference } from '../../shared/diff/diff-rows';
import {
  MARK_LEAD,
  scrollToLead,
  whenFound,
} from '../../shared/diff/scroll-into-view';
import { toggled } from '../../shared/diff/toggled';
import { IconComponent } from '../../shared/icon.component';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { Toasts } from '../../shared/toasts';
import {
  estimatedHeight,
  filesByStep,
  markedLines,
  NOT_IN_STORY,
  openThreadsByFile,
  placeOf,
  startsCollapsed,
  stepFile,
  stepFilter,
} from './changes';
import { FileDiffComponent } from './file-diff.component';
import { contextTree, fileTree, treeOrder } from './file-tree';
import { FileTreeComponent } from './file-tree.component';
import { clampTreeWidth, storedTreeWidth, TREE_WIDTH_KEY } from './tree-width';

/** The localStorage key of the diff layout (unified or split, add-web D6). */
export const DIFF_MODE_KEY = 'changebook.diffMode';
/** The height of a file's sticky header: a marked line scrolls in below it. */
const HEADER = 44;

type DiffMode = 'unified' | 'split';

const storedMode = (): DiffMode => {
  try {
    return localStorage.getItem(DIFF_MODE_KEY) === 'split'
      ? 'split'
      : 'unified';
  } catch {
    return 'unified';
  }
};

const NO_COVERAGE: ReadonlyMap<string, readonly CoveringPlace[]> = new Map();
const NO_THREADS: ReadonlyMap<string, readonly Thread[]> = new Map();

/** The threads docked in a file's diff and in its whole view. */
interface FileDocked {
  readonly patch: ReadonlyMap<string, readonly Thread[]>;
  readonly code: ReadonlyMap<string, readonly Thread[]>;
}

/**
 * The Changes tab (add-web D6, lean-version-index D6): the file tree with a filter beside every file's diff, one after
 * another, unified or split (remembered); large files and those past the fiftieth start folded. The tab knows the
 * files by their summaries; an open file's body renders and loads its diff when it comes near the screen (a file
 * with open threads at once, so its pins are on the page), a folded one when it is opened. Going to a file, a line
 * (`?at=`) or a thread (`?thread=`) loads and renders that file first, then scrolls. A line number selects that line
 * (Shift extends it on the same side) and keeps it in the URL (`?at=`), so "Copy reference" on the file copies it
 * and the link opens here again; `?at=` from elsewhere ("Open in Changes", a deep link) scrolls to its lines and
 * marks them. `j`/`k` go to the next and previous file. The tree's group "Referenced, unchanged" lists the files
 * the story refers to that the change does not touch (add-plan-phase D6); they open whole in the pane. A step
 * filter (`?step=`) shows only the files one walkthrough step refers to, or those no step refers to (`?step=none`);
 * the first 50 of them start open, and the files it hides are neither rendered nor loaded. Going to a file outside
 * the filter (`?at=`, `?thread=`) shows all files again first.
 */
@Component({
  selector: 'app-changes-tab',
  imports: [
    ButtonDirective,
    FieldDirective,
    FileDiffComponent,
    FileTreeComponent,
    IconComponent,
    ResizeHandleDirective,
  ],
  host: { class: 'block @container' },
  template: `
    @if (version.index()) {
      <div
        class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 max-phone:px-4"
      >
        <button
          type="button"
          appButton
          size="sm"
          class="@4xl:hidden"
          [attr.aria-expanded]="treeOpen()"
          (click)="treeOpen.set(!treeOpen())"
        >
          <app-icon name="folder" class="size-3.5" />Files
        </button>
        @if (storySteps().length > 0) {
          <label class="sr-only" for="changes-step">Show the files of</label>
          <select
            id="changes-step"
            appField
            class="max-w-full min-w-0 pr-2 @4xl:max-w-96"
            (change)="pickStep($any($event.target).value)"
          >
            <option value="" [selected]="stepValue() === ''">
              All changes ({{ files().length }})
            </option>
            @for (step of storySteps(); track step.slug) {
              <option
                [value]="step.slug"
                [selected]="stepValue() === step.slug"
              >
                {{ step.label }} ({{ step.files.length + step.context.length }})
              </option>
            }
            <option
              [value]="notInStory"
              [selected]="stepValue() === notInStory"
            >
              Not in the story ({{ untold().length }})
            </option>
          </select>
        }
        <p class="m-0 text-note text-graphite">
          {{ summary().files }}
          <span class="ml-1 font-mono tabular-nums">
            <span class="text-add-text">+{{ summary().additions }}</span>
            <span class="text-del-text"> −{{ summary().deletions }}</span>
          </span>
        </p>
        <div class="ml-auto flex items-center gap-2">
          <div
            class="inline-flex rounded-control border border-edge bg-paper p-0.5 max-phone:hidden"
            role="group"
            aria-label="Diff layout"
          >
            @for (option of modes; track option.mode) {
              <button
                type="button"
                class="h-7 rounded-small border-0 bg-transparent px-2.5 text-label font-medium text-graphite transition-[background-color,color] duration-(--app-press) ease-app hover:text-ink aria-pressed:bg-inset aria-pressed:text-ink"
                [attr.aria-pressed]="mode() === option.mode"
                (click)="setMode(option.mode)"
              >
                {{ option.label }}
              </button>
            }
          </div>
          <button
            type="button"
            appButton
            size="sm"
            variant="ghost"
            (click)="foldAll()"
          >
            <app-icon [name]="allOpen() ? 'fold' : 'unfold'" class="size-3.5" />
            {{ allOpen() ? 'Fold all' : 'Unfold all' }}
          </button>
        </div>
      </div>
      <div
        #grid
        class="grid items-start gap-5 @4xl:grid-cols-[max(--spacing(68),min(var(--tree-w,0px),100%-500px))_minmax(0,1fr)]"
        [style.--tree-w]="treeWidth() === null ? null : treeWidth() + 'px'"
      >
        <div
          class="relative @4xl:sticky @4xl:top-bar-5 @4xl:block max-phone:mx-4"
          [class.hidden]="!treeOpen()"
        >
          <nav
            class="sheet max-h-below-bar-10 overflow-auto p-2.5"
            aria-label="Files"
          >
            <app-file-tree
              [nodes]="tree()"
              [context]="contextTree()"
              [current]="current()"
              [query]="query()"
              (queryChange)="query.set($event)"
              (fileSelect)="goTo($event)"
              (contextSelect)="openContext($event)"
            />
          </nav>
          <div
            appResizeHandle
            edge="right"
            class="absolute inset-y-0 -right-3.5 z-10 hidden w-2 @4xl:block"
            aria-label="Resize the file tree"
            (widthChange)="resizeTree($event)"
          ></div>
        </div>
        <div class="flex min-w-0 flex-col gap-4">
          @for (entry of entries(); track entry.file.path) {
            <app-file-diff
              class="max-phone:rounded-none max-phone:shadow-none"
              [file]="entry.file"
              [part]="entry.part"
              [load]="entry.load"
              [show]="entry.show"
              [estimate]="entry.estimate"
              [collapsed]="entry.collapsed"
              [view]="entry.view"
              [mode]="mode()"
              [mark]="entry.mark"
              [copyTarget]="entry.copyTarget"
              [coverage]="entry.coverage"
              [patchThreads]="entry.patchThreads"
              [codeThreads]="entry.codeThreads"
              [references]="entry.references"
              [openThreads]="entry.openThreads"
              (needed)="need(entry.file.path)"
              (foldToggle)="toggle(entry.file.path, entry.collapsed)"
              (viewChange)="setView(entry.file.path, $event)"
              (copyReference)="copy($event)"
              (linePick)="pick(entry.file.path, entry.view, $event)"
              (reveal)="refs.reveal($event)"
            />
          } @empty {
            <p class="sheet m-0 px-6 py-8 text-ui text-mist">
              @if (filter() === null) {
                This version changes no files.
              } @else if (stepValue() === notInStory) {
                The story refers to every file this version changes.
              } @else {
                This step refers to no changed file, only to unchanged ones.
              }
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class ChangesTabComponent {
  readonly version = inject(VersionStore);
  readonly #fileParts = inject(FilePartsStore);
  readonly refs = inject(ReferenceService);
  readonly #threads = inject(ThreadsStore);
  readonly #router = inject(Router);
  readonly #toasts = inject(Toasts);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly label = 'Changes';
  readonly modes = [
    { mode: 'unified', label: 'Unified' },
    { mode: 'split', label: 'Split' },
  ] as const;

  readonly #storedMode = signal<DiffMode>(storedMode());
  readonly #phone = signal(false);
  /** Split on request, but unified on phones. */
  readonly mode = computed<DiffMode>(() =>
    this.#phone() ? 'unified' : this.#storedMode(),
  );
  readonly query = signal('');
  readonly treeOpen = signal(false);
  /** The file tree's width dragged by the reader (px), remembered; null for the default. */
  readonly treeWidth = signal<number | null>(
    storedTreeWidth(localStorage.getItem(TREE_WIDTH_KEY)),
  );
  readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  readonly current = signal<string | null>(null);
  /** Files folded or unfolded by the reader (else `startsCollapsed`). */
  readonly #folds = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Files shown whole instead of as a diff. */
  readonly #whole = signal<ReadonlySet<string>>(new Set());
  /** Files whose body renders now, near the screen or not: gone to, opened by the reader, or holding open threads. */
  readonly #wanted = signal<ReadonlySet<string>>(new Set());
  /** Files whose body has rendered: their gutter bars and docked threads are worked out. */
  readonly #rendered = signal<ReadonlySet<string>>(new Set());

  readonly notInStory = NOT_IN_STORY;
  /** Every touched file of the version. */
  readonly files = computed(() => this.version.index()?.files ?? []);
  /** The files each walkthrough step refers to, and those none refers to. */
  readonly #story = computed(() => {
    const index = this.version.index();
    return index === null ? { steps: [], untold: [] } : filesByStep(index);
  });
  readonly storySteps = computed(() => this.#story().steps);
  readonly untold = computed(() => this.#story().untold);
  /** The files the step filter shows, or null for all. */
  readonly filter = computed(() => stepFilter(this.#story(), this.refs.step()));
  /** The option the step filter shows: `''` for all changes. */
  readonly stepValue = computed(() =>
    this.filter() === null ? '' : (this.refs.step() ?? ''),
  );
  /** The touched files shown: all, or the step filter's. */
  readonly #files = computed(() => {
    const filter = this.filter();
    if (filter === null) return this.files();
    const shown = new Set(filter.files);
    return this.files().filter((file) => shown.has(file.path));
  });
  readonly #threadCounts = computed(() => {
    const index = this.version.index();
    return index === null
      ? new Map<string, number>()
      : openThreadsByFile(index, this.#threads.threads());
  });
  readonly tree = computed(() => fileTree(this.#files(), this.#threadCounts()));
  /** The files the story refers to that the change does not touch (add-plan-phase D6). */
  readonly contextTree = computed(() =>
    contextTree(
      this.filter()?.context ?? this.version.index()?.context ?? [],
      this.#threadCounts(),
    ),
  );
  readonly #order = computed(() => treeOrder(this.tree()));

  /** What `?at=` names here: a file, its view and its marked lines. */
  readonly place = computed(() => {
    const index = this.version.index();
    return index === null ? null : placeOf(index, this.refs.at());
  });

  readonly summary = computed(() => {
    const files = this.#files();
    return {
      files: `${files.length} ${files.length === 1 ? 'file' : 'files'}`,
      additions: files.reduce((sum, f) => sum + f.added, 0),
      deletions: files.reduce((sum, f) => sum + f.deleted, 0),
    };
  });

  /** How often the bundle refers to each file's diff (the index's back-links). */
  readonly #references = computed(() => {
    const backlinks = this.version.index()?.backlinks ?? {};
    return new Map(
      this.#files().map((file) => [
        file.path,
        backlinks[formatReference({ kind: 'patch', path: file.path })]
          ?.length ?? 0,
      ]),
    );
  });

  /** The gutter bars of the rendered files. */
  readonly #coverage = computed(() => {
    const index = this.version.index();
    const rendered = this.#rendered();
    const coverage = new Map<
      string,
      ReadonlyMap<string, readonly CoveringPlace[]>
    >();
    if (index === null) return coverage;
    for (const file of this.#files())
      if (rendered.has(file.path))
        coverage.set(file.path, lineCoverage(index, file));
    return coverage;
  });

  /** The threads docked in the rendered files' diffs and whole views. */
  readonly #docked = computed(() => {
    const index = this.version.index();
    const threads = this.#threads.threads();
    const showResolved = this.#threads.showResolved();
    const rendered = this.#rendered();
    const docked = new Map<string, FileDocked>();
    if (index === null) return docked;
    for (const file of this.#files())
      if (rendered.has(file.path))
        docked.set(file.path, {
          patch: dockedThreads(index, threads, file, 'patch', showResolved),
          code: dockedThreads(index, threads, file, 'code', showResolved),
        });
    return docked;
  });

  readonly entries = computed(() => {
    const byPath = new Map(this.#files().map((file) => [file.path, file]));
    const references = this.#references();
    const coverage = this.#coverage();
    const docked = this.#docked();
    const counts = this.#threadCounts();
    const folds = this.#folds();
    const whole = this.#whole();
    const wanted = this.#wanted();
    const place = this.place();
    const files = this.#fileParts.files();
    const mode = this.mode();
    const phone = this.#phone();
    return this.#order().flatMap((path, position) => {
      const file = byPath.get(path);
      if (file === undefined) return [];
      const view: 'patch' | 'code' = whole.has(path) ? 'code' : 'patch';
      const here = place?.path === path && place.view === view ? place : null;
      const lines = markedLines(here);
      const openThreads = counts.get(path) ?? 0;
      return [
        {
          file,
          part: files.parts(path),
          load: fileLoad(files, path),
          show: wanted.has(path) || openThreads > 0,
          estimate: estimatedHeight(file, view, mode, phone),
          collapsed: folds.get(path) ?? startsCollapsed(file, position),
          view,
          mark: here?.mark ?? null,
          copyTarget:
            lines === null
              ? formatReference({ kind: view, path })
              : linesReference(view, path, lines),
          coverage: coverage.get(path) ?? NO_COVERAGE,
          patchThreads: docked.get(path)?.patch ?? NO_THREADS,
          codeThreads: docked.get(path)?.code ?? NO_THREADS,
          references: references.get(path) ?? 0,
          openThreads,
        },
      ];
    });
  });

  readonly allOpen = computed(() =>
    this.entries().every((entry) => !entry.collapsed),
  );

  /** The `?at=` this tab wrote itself (a picked line): no scrolling for it. */
  #picked: string | null = null;
  #scrolledTo: string | null = null;

  constructor() {
    const media = window.matchMedia('(width < 47.5rem)');
    this.#phone.set(media.matches);
    const onMedia = (event: MediaQueryListEvent): void =>
      this.#phone.set(event.matches);
    media.addEventListener('change', onMedia);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', onMedia),
    );

    // A place named from elsewhere unfolds its file, renders it and shows the view it names.
    effect(() => {
      const place = this.place();
      if (place === null) return;
      untracked(() => {
        this.#showAllFor(place.path);
        this.#show(place.path);
        this.#whole.update((whole) =>
          toggled(whole, place.path, place.view === 'code'),
        );
        this.current.set(place.path);
      });
    });

    // Then, once its body has rendered, scroll to the marked lines (or the file).
    afterRenderEffect((onCleanup) => {
      const at = this.refs.at();
      const place = this.place();
      if (at === null || place === null || at === this.#scrolledTo) return;
      this.#scrolledTo = at;
      if (at === this.#picked) return;
      onCleanup(
        this.#whenShown(place.path, (sheet) => {
          const marked =
            place.mark === null
              ? null
              : sheet.querySelector<HTMLElement>('[data-mark-first]');
          if (marked !== null) scrollToLead(marked, HEADER + MARK_LEAD);
          else scrollToLead(sheet, 20);
        }),
      );
    });

    // A thread asked for (`?thread=`, the Feedback list's Show) renders its file, so the comment layer finds its pin.
    effect(() => {
      const id = this.refs.thread();
      const index = this.version.index();
      const thread = this.#threads.threads().find((t) => t.id === id);
      if (index === null || thread === undefined) return;
      if (thread.placement.result === 'outdated') return;
      const place = placeOf(index, placedTarget(thread));
      if (place === null) return;
      untracked(() => {
        this.#showAllFor(place.path);
        this.#show(place.path);
        this.#whole.update((whole) =>
          toggled(whole, place.path, place.view === 'code'),
        );
      });
    });

    inject(ShortcutRegistry).register([
      {
        key: 'j',
        label: 'Next file',
        group: 'Changes',
        run: () => this.#step(1),
      },
      {
        key: 'k',
        label: 'Previous file',
        group: 'Changes',
        run: () => this.#step(-1),
      },
    ]);
  }

  /**
   * Shows the files of a step (`''`: all changes, `none`: those no step refers to) and keeps the choice in the URL
   * (`?step=`). A place or thread outside the new filter leaves the URL, so going there does not undo the choice.
   */
  pickStep(step: string): void {
    const filter = stepFilter(this.#story(), step === '' ? null : step);
    const index = this.version.index();
    const outside = (ref: string | null | undefined): boolean => {
      if (filter === null || index === null || ref == null) return false;
      const place = placeOf(index, ref);
      return place !== null && !filter.files.includes(place.path);
    };
    const thread = this.#threads
      .threads()
      .find((t) => t.id === this.refs.thread());
    void this.#router.navigate([], {
      queryParams: {
        step: step === '' ? null : step,
        ...(outside(this.refs.at()) ? { at: null } : {}),
        ...(thread !== undefined &&
        thread.placement.result !== 'outdated' &&
        outside(placedTarget(thread))
          ? { thread: null }
          : {}),
      },
      queryParamsHandling: 'merge',
    });
  }

  /** Going to a touched file the step filter hides: show all changes first (`?step=` leaves the URL). */
  #showAllFor(path: string): void {
    const filter = this.filter();
    if (filter === null || filter.files.includes(path)) return;
    void this.#router.navigate([], {
      queryParams: { step: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setMode(mode: DiffMode): void {
    this.#storedMode.set(mode);
    try {
      localStorage.setItem(DIFF_MODE_KEY, mode);
    } catch {
      // A browser without storage keeps the choice for this page only.
    }
  }

  /** Sets the file tree's width from a drag or a key, kept within the tab; null goes back to the default. */
  resizeTree(width: number | null): void {
    const room = this.grid()?.nativeElement.getBoundingClientRect().width;
    const clamped =
      width === null || room === undefined ? null : clampTreeWidth(width, room);
    this.treeWidth.set(clamped);
    try {
      if (clamped === null) localStorage.removeItem(TREE_WIDTH_KEY);
      else localStorage.setItem(TREE_WIDTH_KEY, String(clamped));
    } catch {
      // A browser without storage keeps the width for this page only.
    }
  }

  /** Folds or unfolds a file; a file opened by the reader renders and loads at once. */
  toggle(path: string, collapsed: boolean): void {
    if (collapsed) this.#show(path);
    else this.#folds.update((folds) => new Map(folds).set(path, true));
  }

  /** A file's body has rendered: load its parts, and work out its gutter bars and docked threads. */
  need(path: string): void {
    this.#rendered.update((rendered) => toggled(rendered, path, true));
    void this.#fileParts.load(path);
  }

  foldAll(): void {
    const fold = this.allOpen();
    this.#folds.set(new Map(this.#order().map((path) => [path, fold])));
  }

  setView(path: string, view: 'patch' | 'code'): void {
    this.#whole.update((whole) => toggled(whole, path, view === 'code'));
  }

  /**
   * Goes to a file (the tree, `j`/`k`): unfolds it, renders and loads its body, then scrolls to its header once the
   * body is on the page, so the view stops there even when the files above it have not rendered yet.
   */
  goTo(path: string): void {
    this.current.set(path);
    this.treeOpen.set(false);
    this.#show(path);
    this.#stopGoing();
    this.#stopGoing = this.#whenShown(path, (sheet) => scrollToLead(sheet, 20));
  }

  #stopGoing: () => void = () => undefined;

  /**
   * Calls `then` with a file's sheet once its body is on the page (lean-version-index D7): after its parts have
   * loaded and the body has rendered with them (or, when the load failed, once the sheet is there). Answers a
   * function that stops waiting.
   */
  #whenShown(path: string, then: (sheet: HTMLElement) => void): () => void {
    let stop = (): void => undefined;
    let stopped = false;
    void this.#fileParts.load(path).then((loaded) => {
      if (stopped) return;
      stop = whenFound(() => {
        const sheet = this.#fileElement(path);
        return sheet === null ||
          (loaded && sheet.querySelector('[data-file-body]') === null)
          ? null
          : sheet;
      }, then);
    });
    return () => {
      stopped = true;
      stop();
    };
  }

  /** Unfolds a file and renders its body now, wherever it is; it loads as it renders (`need`). */
  #show(path: string): void {
    this.#folds.update((folds) => new Map(folds).set(path, false));
    this.#wanted.update((wanted) => toggled(wanted, path, true));
    void this.#fileParts.load(path);
  }

  /** A context file from the tree: it has no diff here, so it opens whole in the pane. */
  openContext(path: string): void {
    this.current.set(path);
    this.treeOpen.set(false);
    this.refs.open(formatReference({ kind: 'code', path }));
  }

  /** A line number: select it (Shift extends the selection on its side) and keep it in the URL. */
  pick(path: string, view: 'patch' | 'code', pick: LinePick): void {
    const place = this.place();
    const lines =
      place?.path === path && place.view === view ? markedLines(place) : null;
    const range =
      pick.event.shiftKey && lines !== null
        ? extendRange({ side: lines.side, line: lines.first }, pick)
        : { side: pick.side, first: pick.line, last: pick.line };
    const ref = linesReference(view, path, range);
    this.#picked = ref;
    this.current.set(path);
    void this.#router.navigate([], {
      queryParams: { at: ref },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  async copy(ref: string): Promise<void> {
    this.#toasts.show(
      (await this.refs.copy(ref))
        ? `Copied ${ref}`
        : 'The browser did not allow copying.',
    );
  }

  #step(step: 1 | -1): void {
    const next = stepFile(this.#order(), this.current(), step);
    if (next !== undefined) this.goTo(next);
  }

  #fileElement(path: string): HTMLElement | null {
    return (
      [...this.#host.querySelectorAll<HTMLElement>('[data-file]')].find(
        (element) => element.dataset['file'] === path,
      ) ?? null
    );
  }
}
