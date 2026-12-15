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
} from '@angular/core';
import { Router } from '@angular/router';
import {
  backlinksOf,
  formatReference,
  type PatchFile,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { ReferenceService } from '../../data/reference.service';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { ButtonDirective } from '../../shared/button.directive';
import {
  contentsOf,
  dockedThreads,
  lineCoverage,
  type CoveringPlace,
} from '../../shared/diff/diff-marks';
import type { LinePick } from '../../shared/diff/diff-lines.component';
import {
  extendRange,
  linesReference,
  type FileContents,
} from '../../shared/diff/diff-rows';
import { MARK_LEAD, scrollToLead } from '../../shared/diff/scroll-into-view';
import { toggled } from '../../shared/diff/toggled';
import { IconComponent } from '../../shared/icon.component';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { Toasts } from '../../shared/toasts';
import {
  diffLines,
  LARGE_DIFF,
  markedLines,
  openThreadsByFile,
  placeOf,
  startsCollapsed,
  stepFile,
} from './changes';
import { FileDiffComponent } from './file-diff.component';
import { contextTree, fileTree, treeOrder } from './file-tree';
import { FileTreeComponent } from './file-tree.component';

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

/** What a file needs that changes only with the version: contents, back-links, sizes. */
interface FileFixed {
  readonly file: PatchFile;
  readonly contents: FileContents;
  readonly coverage: ReadonlyMap<string, readonly CoveringPlace[]>;
  readonly references: number;
  readonly lineCount: number;
  readonly large: boolean;
}

/** The threads docked in a file's diff and in its whole view. */
interface FileDocked {
  readonly patch: ReadonlyMap<string, readonly Thread[]>;
  readonly code: ReadonlyMap<string, readonly Thread[]>;
}

/**
 * The Changes tab (add-web D6): the file tree with a filter beside every file's diff, one after another, unified or
 * split (remembered); large files and those past the twentieth start folded. A line number selects that line
 * (Shift extends it on the same side) and keeps it in the URL (`?at=`), so "Copy reference" on the file copies it
 * and the link opens here again; `?at=` from elsewhere ("Open in Changes", a deep link) scrolls to its lines and
 * marks them. `j`/`k` go to the next and previous file. The tree's group "Referenced, unchanged" lists the files
 * the story refers to that the change does not touch (add-plan-phase D6); they open whole in the pane.
 */
@Component({
  selector: 'app-changes-tab',
  imports: [
    ButtonDirective,
    FileDiffComponent,
    FileTreeComponent,
    IconComponent,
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
        class="grid items-start gap-5 @4xl:grid-cols-[--spacing(68)_minmax(0,1fr)]"
      >
        <nav
          class="sheet max-h-below-bar-10 overflow-auto p-2.5 @4xl:sticky @4xl:top-bar-5 @4xl:block max-phone:mx-4"
          [class.hidden]="!treeOpen()"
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
        <div class="flex min-w-0 flex-col gap-4">
          @for (entry of entries(); track entry.file.path) {
            <app-file-diff
              class="max-phone:rounded-none max-phone:shadow-none"
              [file]="entry.file"
              [contents]="entry.contents"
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
              [lineCount]="entry.lineCount"
              [large]="entry.large"
              (foldToggle)="toggle(entry.file.path, entry.collapsed)"
              (viewChange)="setView(entry.file.path, $event)"
              (copyReference)="copy($event)"
              (linePick)="pick(entry.file.path, entry.view, $event)"
              (reveal)="refs.reveal($event)"
            />
          } @empty {
            <p class="sheet m-0 px-6 py-8 text-ui text-mist">
              This version changes no files.
            </p>
          }
        </div>
      </div>
    }
  `,
})
export class ChangesTabComponent {
  readonly version = inject(VersionStore);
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
  readonly current = signal<string | null>(null);
  /** Files folded or unfolded by the reader (else `startsCollapsed`). */
  readonly #folds = signal<ReadonlyMap<string, boolean>>(new Map());
  /** Files shown whole instead of as a diff. */
  readonly #whole = signal<ReadonlySet<string>>(new Set());

  readonly #files = computed(() => this.version.index()?.patch ?? []);
  readonly #threadCounts = computed(() => {
    const index = this.version.index();
    return index === null
      ? new Map<string, number>()
      : openThreadsByFile(index, this.#threads.threads());
  });
  readonly tree = computed(() => fileTree(this.#files(), this.#threadCounts()));
  /** The files the story refers to that the change does not touch (add-plan-phase D6). */
  readonly contextTree = computed(() =>
    contextTree(this.version.index()?.context ?? [], this.#threadCounts()),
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
      additions: files.reduce((sum, f) => sum + f.additions, 0),
      deletions: files.reduce((sum, f) => sum + f.deletions, 0),
    };
  });

  readonly #fixed = computed(() => {
    const index = this.version.index();
    const fixed = new Map<string, FileFixed>();
    if (index === null) return fixed;
    for (const file of this.#files()) {
      const lineCount = diffLines(file);
      fixed.set(file.path, {
        file,
        contents: contentsOf(index, file),
        coverage: lineCoverage(index, file),
        references: backlinksOf(
          index,
          formatReference({ kind: 'patch', path: file.path }),
        ).length,
        lineCount,
        large: lineCount > LARGE_DIFF,
      });
    }
    return fixed;
  });

  readonly #docked = computed(() => {
    const index = this.version.index();
    const threads = this.#threads.threads();
    const showResolved = this.#threads.showResolved();
    const docked = new Map<string, FileDocked>();
    if (index === null) return docked;
    for (const file of this.#files())
      docked.set(file.path, {
        patch: dockedThreads(index, threads, file, 'patch', showResolved),
        code: dockedThreads(index, threads, file, 'code', showResolved),
      });
    return docked;
  });

  readonly entries = computed(() => {
    const fixed = this.#fixed();
    const docked = this.#docked();
    const counts = this.#threadCounts();
    const folds = this.#folds();
    const whole = this.#whole();
    const place = this.place();
    return this.#order().flatMap((path, position) => {
      const base = fixed.get(path);
      const threads = docked.get(path);
      if (base === undefined || threads === undefined) return [];
      const view: 'patch' | 'code' = whole.has(path) ? 'code' : 'patch';
      const here = place?.path === path && place.view === view ? place : null;
      const lines = markedLines(here);
      return [
        {
          ...base,
          collapsed: folds.get(path) ?? startsCollapsed(base.file, position),
          view,
          mark: here?.mark ?? null,
          copyTarget:
            lines === null
              ? formatReference({ kind: view, path })
              : linesReference(view, path, lines),
          patchThreads: threads.patch,
          codeThreads: threads.code,
          openThreads: counts.get(path) ?? 0,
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

    // A place named from elsewhere unfolds its file and shows the view it names.
    effect(() => {
      const place = this.place();
      if (place === null) return;
      untracked(() => {
        this.#folds.update((folds) => new Map(folds).set(place.path, false));
        this.#whole.update((whole) =>
          toggled(whole, place.path, place.view === 'code'),
        );
        this.current.set(place.path);
      });
    });

    afterRenderEffect(() => {
      const at = this.refs.at();
      const place = this.place();
      if (at === null || place === null || at === this.#scrolledTo) return;
      this.#scrolledTo = at;
      if (at === this.#picked) return;
      const sheet = this.#fileElement(place.path);
      if (sheet === null) return;
      const marked = sheet.querySelector<HTMLElement>('[data-mark-first]');
      if (marked !== null) scrollToLead(marked, HEADER + MARK_LEAD);
      else scrollToLead(sheet, 20);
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

  setMode(mode: DiffMode): void {
    this.#storedMode.set(mode);
    try {
      localStorage.setItem(DIFF_MODE_KEY, mode);
    } catch {
      // A browser without storage keeps the choice for this page only.
    }
  }

  toggle(path: string, collapsed: boolean): void {
    this.#folds.update((folds) => new Map(folds).set(path, !collapsed));
  }

  foldAll(): void {
    const fold = this.allOpen();
    this.#folds.set(new Map(this.#order().map((path) => [path, fold])));
  }

  setView(path: string, view: 'patch' | 'code'): void {
    this.#whole.update((whole) => toggled(whole, path, view === 'code'));
  }

  goTo(path: string): void {
    this.current.set(path);
    this.treeOpen.set(false);
    this.#folds.update((folds) => new Map(folds).set(path, false));
    requestAnimationFrame(() => {
      const sheet = this.#fileElement(path);
      if (sheet !== null) scrollToLead(sheet, 20);
    });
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
