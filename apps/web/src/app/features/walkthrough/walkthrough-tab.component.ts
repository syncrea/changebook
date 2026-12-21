import { TemplatePortal } from '@angular/cdk/portal';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  viewChildren,
  ViewContainerRef,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { locateReference, type StepNews } from '@changebook/format';
import { apiPaths } from '@changebook/format/contract';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { ReferenceService } from '../../data/reference.service';
import { fileOf } from '../../data/references';
import { lastReviewedBefore, ReviewedStore } from '../../data/reviewed.store';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { IconComponent } from '../../shared/icon.component';
import { KeyDirective } from '../../shared/key.directive';
import { RailSlot } from '../../shared/rail-slot';
import {
  renderMarkdown,
  trustHtml,
  type MarkdownOptions,
} from '../../shared/render-markdown';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { barHeight } from '../../shared/sticky-bar';
import { previewOf } from '../../shared/walk/ref-preview';
import {
  RefLinksDirective,
  type RefPreview,
  type RefRequest,
} from '../../shared/walk/ref-links.directive';
import { VerdictRowComponent } from '../../shared/comments/verdict-row.component';
import { WalkBlockComponent } from '../../shared/walk/walk-block.component';
import {
  canonicalOf,
  NEWS_WORDS,
  newsLine,
  stepInView,
  stepOfPlace,
  stepThreadsOf,
  stepViewsOf,
} from '../../shared/walk/walk-view';

/** Air below the sticky step line before a step counts as the one in view. */
const SPY_AIR = 96;
/** The sticky step line's height (it sticks below the change view's bar, `--bar-h`). */
const LINE_HEIGHT = 44;
/** How long a place a back-link went to stands out. */
const PULSE_MS = 1800;
/** How long to wait for a place to appear (a diagram still drawing): tries of 100 ms. */
const REVEAL_TRIES = 30;
/** How long a move by key keeps its step marked when the browser sends no `scrollend`. */
const SETTLE_MS = 1200;
/** The preview's width (`w-100`). */
const PREVIEW_WIDTH = 400;

const reducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const plural = (n: number, one: string, many: string): string =>
  `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`;

/**
 * The Walkthrough tab (add-web D3, D4): the summary and the commits, then the steps block by block (Markdown,
 * Mermaid, reference chips), the sticky step line, `j`/`k`, the step rail attached to `RailSlot`, hover previews
 * of references, and going to a place (`?at=`) with a pulse. From the second review round on it says what is new since
 * the version reviewed last: a mark on new and changed steps, the numbers of the others dimmed, never their text. A
 * routed container.
 */
@Component({
  selector: 'app-walkthrough-tab',
  imports: [
    IconComponent,
    KeyDirective,
    RefLinksDirective,
    RouterLink,
    VerdictRowComponent,
    WalkBlockComponent,
  ],
  providers: [ReviewedStore],
  host: {
    class: 'block',
    '(window:scroll)': 'spy()',
    '(window:resize)': 'spy()',
  },
  template: `
    <ng-template #stepRail>
      <div class="flex flex-col gap-1 pt-1.5">
        @for (step of railSteps(); track step.slug) {
          <button
            type="button"
            class="group relative grid size-9 place-items-center rounded-rail border-0 bg-transparent p-0 font-mono text-address font-medium text-mist transition-[background-color,color] duration-(--app-press) ease-app hover:bg-quiet hover:text-ink aria-[current=step]:bg-paper aria-[current=step]:font-semibold aria-[current=step]:text-ink aria-[current=step]:shadow-ring"
            [attr.aria-current]="step.current ? 'step' : null"
            [attr.aria-label]="step.label"
            (click)="goTo(step.number)"
          >
            @if (step.number === 0) {
              <app-icon name="walkthrough" class="size-3.75" />
            } @else {
              <span [class.opacity-45]="step.dimmed">{{ step.number }}</span>
            }
            @if (step.threads) {
              <span
                class="absolute top-1.5 right-1.5 size-1.5 rounded-full"
                [class]="step.threads === 'open' ? 'bg-pencil' : 'bg-edge'"
                aria-hidden="true"
              ></span>
            }
            <span
              class="pointer-events-none absolute top-1/2 left-11 z-5 -translate-y-1/2 rounded-small bg-ink px-2 py-1.25 font-sans text-label font-medium whitespace-nowrap text-paper opacity-0 transition-opacity duration-(--app-press) group-hover:opacity-100 group-focus-visible:opacity-100"
              aria-hidden="true"
              >{{ step.name }}</span
            >
          </button>
        }
      </div>
    </ng-template>

    <article
      class="sheet min-h-120 max-phone:rounded-none max-phone:shadow-none"
      aria-label="Walkthrough"
    >
      @if (steps().length > 0) {
        <div
          class="sticky top-bar z-3 flex h-11 items-center gap-2.5 rounded-t-sheet border-b border-seam bg-paper/94 px-sheet text-note text-mist backdrop-blur-sm max-phone:rounded-none max-phone:pr-2 max-phone:pl-4"
          aria-live="polite"
        >
          <span class="shrink-0 font-mono text-caption">{{
            line().position
          }}</span>
          <span class="truncate font-medium text-ink">{{ line().name }}</span>
          <span class="flex-1"></span>
          <span class="inline-flex shrink-0 gap-0.5">
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1.5 rounded-small border-0 bg-transparent px-2 text-label text-graphite hover:bg-wash hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
              aria-label="Previous step"
              aria-keyshortcuts="k"
              [disabled]="atFirst()"
              (click)="move(-1)"
            >
              <app-icon name="up" class="size-3.5" /><kbd
                appKey
                class="max-phone:hidden"
                >k</kbd
              >
            </button>
            <button
              type="button"
              class="inline-flex h-7 items-center gap-1.5 rounded-small border-0 bg-transparent px-2 text-label text-graphite hover:bg-wash hover:text-ink disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
              aria-label="Next step"
              aria-keyshortcuts="j"
              [disabled]="atLast()"
              (click)="move(1)"
            >
              <app-icon name="down" class="size-3.5" /><kbd
                appKey
                class="max-phone:hidden"
                >j</kbd
              >
            </button>
          </span>
        </div>
      }

      <div
        class="max-w-[64ch] px-sheet pb-12 text-body text-story max-phone:px-4 max-phone:pb-8 max-phone:text-[15.5px]"
        appRefLinks
        [activeRef]="refs.ref()"
        [follow]="!mode.on()"
        (openRef)="open($event)"
        (previewRef)="showPreview($event)"
      >
        @for (step of steps(); track step.slug) {
          @if (step.number === 0) {
            <section
              #stepEl
              class="scroll-mt-bar-13 pt-7"
              [attr.data-step]="step.slug"
            >
              @if (summary(); as text) {
                <p
                  class="m-0 mb-2 text-lede text-ink max-phone:text-body"
                  [innerHTML]="text"
                ></p>
              }
              @if (commits(); as c) {
                <p
                  class="m-0 font-mono text-label text-mist"
                  [class]="news() === null ? 'mb-6' : 'mb-2'"
                >
                  {{ c }}
                </p>
              }
              @if (news(); as n) {
                <p
                  class="m-0 mb-6 text-note text-graphite"
                  data-cb-ui="news"
                  role="note"
                >
                  Since your review of v{{ n.from }}: {{ n.line }}.
                  <a
                    class="whitespace-nowrap text-ink underline decoration-edge underline-offset-3 hover:decoration-ink"
                    [routerLink]="n.compare"
                    >See the differences</a
                  >
                </p>
              }
              @for (block of step.blocks; track block.target) {
                <app-walk-block [block]="block" [options]="markdown()" />
              }
            </section>
          } @else {
            <section
              #stepEl
              class="scroll-mt-bar-13 pt-10"
              [attr.data-step]="step.slug"
              [attr.aria-labelledby]="'step-' + step.slug"
            >
              <div class="mb-3.5 flex items-baseline gap-3.5 max-phone:gap-2.5">
                <span
                  class="min-w-4.5 shrink-0 font-mono text-address font-semibold text-mist"
                  [class.opacity-45]="marks().get(step.slug) === 'same'"
                  aria-hidden="true"
                  >{{ step.number }}</span
                >
                <h2
                  class="m-0 rounded-small text-headline text-balance text-ink"
                  [id]="'step-' + step.slug"
                  [attr.data-cb-target]="step.target"
                  [attr.data-cb-label]="'Step ' + step.number"
                  [innerHTML]="headings()[step.number]"
                ></h2>
                @if (NEWS_WORDS[marks().get(step.slug) ?? 'same']; as word) {
                  <span
                    class="shrink-0 rounded-pill bg-inset px-2 py-0.5 text-tag font-strong whitespace-nowrap text-graphite"
                    data-cb-ui="news"
                    >{{ word }}</span
                  >
                }
              </div>
              <div class="pl-8 max-phone:pl-0">
                @for (block of step.blocks; track block.target) {
                  <app-walk-block [block]="block" [options]="markdown()" />
                }
                @if (step.next; as next) {
                  <button
                    type="button"
                    class="mt-1.5 inline-flex items-center gap-2 rounded-small border-0 bg-transparent px-0 py-1 text-left text-ui text-graphite hover:text-ink"
                    (click)="goTo(step.number + 1)"
                  >
                    <app-icon name="next" class="size-3.75" />Next:
                    <span class="font-strong text-ink">{{ next.name }}</span>
                  </button>
                }
              </div>
            </section>
          }
        } @empty {
          <p class="m-0 pt-10 text-ui text-mist">
            This version has no walkthrough.
          </p>
        }

        @if (steps().length > 1) {
          <section class="mt-11 border-t border-seam pt-5.5">
            <h3 class="m-0 mb-1 text-[15px] font-semibold text-ink">
              End of the walkthrough
            </h3>
            <p class="m-0 mb-3.5 text-button text-mist">{{ endLine() }}</p>
            <app-verdict-row data-cb-ui="verdict" />
          </section>
        }
      </div>
    </article>

    @if (preview(); as p) {
      <div
        class="pointer-events-none fixed z-40 w-100 max-w-[calc(100vw-16px)] overflow-hidden rounded-card border border-hairline bg-paper shadow-pop motion-safe:animate-pop"
        [style.left.px]="p.left"
        [style.top.px]="p.top"
        [style.bottom.px]="p.bottom"
        role="tooltip"
      >
        <div
          class="flex items-center gap-2 border-b border-seam bg-wash px-3 py-2 text-label text-graphite"
        >
          <app-icon [name]="p.content.icon" class="size-3.5 text-mist" />
          <span class="truncate font-medium">{{ p.content.label }}</span>
        </div>
        @if (p.content.loading; as loading) {
          <p class="m-0 px-3 py-2.5 text-note text-mist">
            {{
              loading === 'failed'
                ? 'The text could not be loaded.'
                : 'Loading the text…'
            }}
          </p>
        } @else if (p.content.code) {
          <pre
            class="m-0 overflow-hidden px-3 py-2 text-code break-all whitespace-pre-wrap text-ink"
            >{{ p.content.text }}</pre
          >
          @if (p.content.more > 0) {
            <p
              class="m-0 border-t border-seam px-3 py-1.5 text-label text-mist"
            >
              {{ p.content.more }} more lines
            </p>
          }
        } @else {
          <p class="m-0 px-3 py-2.5 text-note text-charcoal">
            {{ p.content.text }}
          </p>
        }
      </div>
    }
  `,
})
export class WalkthroughTabComponent {
  readonly version = inject(VersionStore);
  readonly #change = inject(ChangeStore);
  readonly #reviewed = inject(ReviewedStore);
  readonly #files = inject(FilePartsStore);
  readonly threads = inject(ThreadsStore);
  readonly mode = inject(CommentModeStore);
  readonly refs = inject(ReferenceService);
  readonly #rail = inject(RailSlot);
  readonly #sanitizer = inject(DomSanitizer);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #injector = inject(Injector);

  private readonly railTemplate =
    viewChild.required<TemplateRef<unknown>>('stepRail');
  private readonly stepElements =
    viewChildren<ElementRef<HTMLElement>>('stepEl');

  readonly steps = computed(() =>
    stepViewsOf(this.version.index()?.walkthrough),
  );

  readonly NEWS_WORDS = NEWS_WORDS;
  /** What is new in each step since the version reviewed last, by slug; empty without one. */
  readonly marks = computed<ReadonlyMap<string, StepNews>>(
    () => this.#reviewed.since()?.steps ?? new Map(),
  );
  /** The line that says so under the summary. */
  readonly news = computed(() => {
    const since = this.#reviewed.since();
    return since === null
      ? null
      : {
          from: since.version,
          line: newsLine(since),
          compare: [
            '/c',
            this.version.id(),
            'compare',
            since.version,
            this.version.number(),
          ],
        };
  });

  /** The step in view: 0 is the intro. */
  readonly current = signal(0);
  readonly atFirst = computed(() => this.current() === 0);
  readonly atLast = computed(() => this.current() >= this.steps().length - 1);

  /** Images load from the version's files; chips of references that do not resolve are marked. */
  readonly markdown = computed<MarkdownOptions>(() => {
    const index = this.version.index();
    const id = this.version.id();
    const n = this.version.number();
    return {
      ...(id === null || n === null
        ? {}
        : {
            assetUrl: (path: string) =>
              apiPaths.versionFile(id, n, `assets/${path}`),
          }),
      ...(index === null
        ? {}
        : { resolves: (ref: string) => locateReference(index, ref).ok }),
    };
  });

  readonly headings = computed(() =>
    this.steps().map((step) =>
      trustHtml(
        this.#sanitizer,
        renderMarkdown(step.heading, { ...this.markdown(), inline: true }),
      ),
    ),
  );

  readonly summary = computed(() => {
    const summary = this.version.index()?.bundle?.summary;
    return summary === undefined
      ? null
      : trustHtml(
          this.#sanitizer,
          renderMarkdown(summary, { ...this.markdown(), inline: true }),
        );
  });

  /** The commits the change spans and its files: `70b23c0 → 2fdb18e · 1 file`. */
  readonly commits = computed(() => {
    const bundle = this.version.index()?.bundle;
    if (bundle === undefined) return null;
    const files = plural(bundle.files.length, 'file', 'files');
    return `${bundle.base.slice(0, 7)} → ${bundle.head.slice(0, 7)} · ${files}`;
  });

  readonly #stepThreads = computed(() => stepThreadsOf(this.threads.threads()));

  readonly railSteps = computed(() =>
    this.steps().map((step) => ({
      slug: step.slug,
      number: step.number,
      name: step.name,
      label: `${step.number === 0 ? 'Intro' : `Step ${step.number}: ${step.name}`}${this.#newsLabel(step.slug)}`,
      dimmed: this.marks().get(step.slug) === 'same',
      current: step.number === this.current(),
      threads: this.#stepThreads().get(step.slug) ?? null,
    })),
  );

  /** The sticky step line: "2 / 3" and the step's name; "Intro" and the change's title at the top. */
  readonly line = computed(() => {
    const steps = this.steps();
    const step = steps[this.current()];
    if (step === undefined || step.number === 0)
      return {
        position: 'Intro',
        name:
          this.version.index()?.walkthrough?.title ??
          this.version.bundle()?.title ??
          '',
      };
    return {
      position: `${step.number} / ${steps.length - 1}`,
      name: step.name,
    };
  });

  readonly endLine = computed(() => {
    const steps = this.steps().length - 1;
    const files = this.version.index()?.files.length ?? 0;
    const open = this.threads.open().length;
    return `${plural(steps, 'step', 'steps')}, ${plural(files, 'file', 'files')}, ${plural(open, 'open thread', 'open threads')}.`;
  });

  readonly #preview = signal<RefPreview | null>(null);
  readonly preview = computed(() => {
    const shown = this.#preview();
    const index = this.version.index();
    if (shown === null || index === null) return null;
    const content = previewOf(index, this.#files.files(), shown.ref);
    if (content === undefined) return null;
    const below = shown.rect.bottom < window.innerHeight * 0.6;
    return {
      content,
      left: Math.max(
        8,
        Math.min(shown.rect.left, window.innerWidth - 8 - PREVIEW_WIDTH),
      ),
      top: below ? shown.rect.bottom + 6 : null,
      bottom: below ? null : window.innerHeight - shown.rect.top + 6,
    };
  });

  /** While a move by key or button scrolls, the step it went to stays marked. */
  #moving = false;
  #moveTimer: ReturnType<typeof setTimeout> | undefined;
  #spyFrame = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    const container = inject(ViewContainerRef);
    let portal: TemplatePortal | null = null;
    effect(() => {
      const made = new TemplatePortal(this.railTemplate(), container);
      untracked(() => {
        portal = made;
        this.#rail.attach(made);
      });
    });
    destroyRef.onDestroy(() => {
      if (portal !== null) this.#rail.detach(portal);
      clearTimeout(this.#moveTimer);
      cancelAnimationFrame(this.#spyFrame);
    });

    inject(ShortcutRegistry).register(
      [
        {
          key: 'j',
          label: 'Next step',
          group: 'Walkthrough',
          run: () => this.move(1),
        },
        {
          key: 'k',
          label: 'Previous step',
          group: 'Walkthrough',
          run: () => this.move(-1),
        },
      ],
      destroyRef,
    );

    effect(() => {
      const id = this.version.id();
      const n = this.version.number();
      const reviews = this.#change.reviews();
      const from =
        n === null || this.#change.id() !== id
          ? null
          : lastReviewedBefore(reviews, n);
      untracked(() => void this.#reviewed.open(id, from));
    });

    // A back-link or "Open in its tab" names a place (`?at=`): go there and let it stand out.
    effect(() => {
      const at = this.refs.at();
      if (at === null || this.steps().length === 0) return;
      untracked(() => this.#reveal(at));
    });
  }

  #newsLabel(slug: string): string {
    const since = this.#reviewed.since();
    const word = NEWS_WORDS[since?.steps.get(slug) ?? 'same'];
    return since === null || word === null
      ? ''
      : ` (${word.toLowerCase()} since v${since.version})`;
  }

  /** Moves one step down (1) or up (-1). */
  move(by: 1 | -1): void {
    const target = this.current() + by;
    if (target >= 0 && target < this.steps().length) this.goTo(target);
  }

  /** Scrolls to step `number` (0: the intro) and marks it at once. */
  goTo(number: number): void {
    const element = this.stepElements()[number]?.nativeElement;
    if (element === undefined) return;
    this.current.set(number);
    this.#holdWhileScrolling();
    element.scrollIntoView({
      behavior: reducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }

  /** Marks the step in view as the reader scrolls (once per frame). */
  spy(): void {
    if (this.#spyFrame !== 0) return;
    this.#spyFrame = requestAnimationFrame(() => {
      this.#spyFrame = 0;
      this.#preview.set(null);
      if (this.#moving) return;
      const elements = this.stepElements().map((e) => e.nativeElement);
      if (elements.length === 0) return;
      const sheetTop = this.#host.nativeElement.getBoundingClientRect().top;
      const line =
        Math.max(sheetTop, barHeight(this.#host.nativeElement)) +
        LINE_HEIGHT +
        SPY_AIR;
      const page = document.documentElement;
      const atEnd =
        window.innerHeight + window.scrollY >= page.scrollHeight - 2;
      this.current.set(
        atEnd && window.scrollY > 0
          ? elements.length - 1
          : stepInView(
              elements.map((e) => e.getBoundingClientRect().top),
              line,
            ),
      );
    });
  }

  open(request: RefRequest): void {
    this.refs.open(request.ref, request.event);
  }

  /** Shows a reference's preview, loading its file first when it is a diff's or a file's (lean-version-index D7). */
  showPreview(preview: RefPreview | null): void {
    this.#preview.set(preview);
    const index = this.version.index();
    const file =
      preview === null || index === null
        ? undefined
        : fileOf(index, preview.ref);
    if (file !== undefined) void this.#files.load(file);
  }

  /** Keeps the step a move went to marked until its scrolling ends (the page may not reach it). */
  #holdWhileScrolling(): void {
    this.#moving = true;
    clearTimeout(this.#moveTimer);
    const settle = (): void => {
      this.#moving = false;
      clearTimeout(this.#moveTimer);
      window.removeEventListener('scrollend', settle);
    };
    window.addEventListener('scrollend', settle, { once: true });
    this.#moveTimer = setTimeout(settle, SETTLE_MS);
  }

  /** Scrolls to a place of the walkthrough and pulses it; waits for diagrams still drawing. */
  #reveal(at: string, tries = 0): void {
    const place = canonicalOf(at) ?? at;
    const step = stepOfPlace(place);
    if (step === undefined) return;
    afterNextRender(
      () => {
        const element = this.#host.nativeElement.querySelector<HTMLElement>(
          `[data-cb-target="${CSS.escape(place)}"]`,
        );
        if (element === null) {
          if (tries < REVEAL_TRIES)
            setTimeout(() => this.#reveal(at, tries + 1), 100);
          return;
        }
        const number = this.steps().findIndex((s) => s.slug === step);
        if (number >= 0) this.current.set(number);
        this.#holdWhileScrolling();
        element.scrollIntoView({
          behavior: reducedMotion() ? 'auto' : 'smooth',
          block: 'center',
        });
        element.classList.remove('cb-pulse');
        void element.getBoundingClientRect();
        element.classList.add('cb-pulse');
        setTimeout(() => element.classList.remove('cb-pulse'), PULSE_MS);
      },
      { injector: this.#injector },
    );
  }
}
