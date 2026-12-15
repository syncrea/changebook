import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { resolveReference } from '@changebook/format';
import { apiPaths } from '@changebook/format/contract';

import { ReferenceService } from '../../data/reference.service';
import { backlinkRowsOf, type BacklinkRow } from '../../data/references';
import { VersionStore } from '../../data/version.store';
import { IconComponent } from '../../shared/icon.component';
import type { IconName } from '../../shared/icons';
import type { PaneContentOutputs } from '../../shared/pane/pane-content';
import { DocSectionComponent } from '../../shared/spec/doc-section.component';
import {
  capabilityView,
  docView,
  entryOf,
  specEntries,
  type SpecEntry,
} from '../../shared/spec/openspec-view';
import type { MarkdownOptions } from '../../shared/render-markdown';
import { RequirementCardComponent } from '../../shared/spec/requirement-card.component';
import { Toasts } from '../../shared/toasts';

const ENTRY_ICONS: Readonly<Record<string, IconName>> = {
  'openspec:proposal': 'walkthrough',
  'openspec:design': 'design',
  'openspec:tasks': 'check',
};

/** How long a place shown by `?at=` stands out (the highlighter fading). */
const FLASH_MS = 1600;

/**
 * The Spec tab (add-web D7): a side list (Proposal, Design, Tasks, then each capability) and the document picked
 * there. Documents show their sections with heading anchors and "Copy reference"; delta specs show each requirement
 * as a card with its operation, its scenarios and its back-links; tasks are a read-only checklist. The document and
 * the place in view follow `?at=` (a link, "Open in Spec", a back-link), which scrolls there and makes it stand out
 * briefly.
 */
@Component({
  selector: 'app-spec-tab',
  imports: [DocSectionComponent, IconComponent, RequirementCardComponent],
  host: { class: 'block' },
  template: `
    @if (entries().length === 0) {
      <section
        class="sheet px-sheet py-10 max-phone:rounded-none max-phone:px-4 max-phone:shadow-none"
        aria-label="Spec"
      >
        <p class="m-0 text-ui text-mist">
          This version has no OpenSpec change.
        </p>
      </section>
    } @else {
      <section
        class="sheet grid min-h-120 grid-cols-[13rem_minmax(0,1fr)] max-wide:grid-cols-[11.5rem_minmax(0,1fr)] max-phone:block max-phone:rounded-none max-phone:shadow-none"
        aria-label="Spec"
      >
        <nav
          class="border-r border-seam px-3 py-6 max-phone:sticky max-phone:top-0 max-phone:z-10 max-phone:overflow-x-auto max-phone:border-r-0 max-phone:border-b max-phone:bg-paper max-phone:px-3 max-phone:py-2"
          aria-label="Documents of the OpenSpec change"
        >
          <ul
            class="sticky top-5 m-0 flex list-none flex-col gap-0.5 p-0 max-phone:static max-phone:flex-row max-phone:gap-1"
          >
            @for (entry of entries(); track entry.ref) {
              @if (
                entry.kind === 'capability' && $index === firstCapability()
              ) {
                <li
                  class="mt-4 mb-1 px-2.5 text-caption font-strong text-mist max-phone:hidden"
                  aria-hidden="true"
                >
                  Capabilities
                </li>
              }
              <li class="shrink-0">
                <button
                  type="button"
                  class="flex w-full items-center gap-2 rounded-control border-0 px-2.5 py-1.5 text-left text-ui transition-[background-color,color] duration-(--app-press) ease-app max-phone:whitespace-nowrap"
                  [class]="
                    entry.ref === current()?.ref
                      ? 'bg-inset font-medium text-ink'
                      : 'bg-transparent text-graphite hover:bg-wash hover:text-ink'
                  "
                  [attr.aria-current]="
                    entry.ref === current()?.ref ? 'page' : null
                  "
                  (click)="show(entry)"
                >
                  <app-icon [name]="iconOf(entry)" class="size-3.5 text-mist" />
                  <span
                    class="min-w-0 flex-1 truncate"
                    [class.font-mono]="entry.kind === 'capability'"
                    [class.text-address]="entry.kind === 'capability'"
                    >{{ entry.label }}</span
                  >
                  @if (entry.count !== null) {
                    <span class="font-mono text-label text-mist">{{
                      entry.count
                    }}</span>
                  }
                </button>
              </li>
            }
          </ul>
        </nav>

        <article
          class="min-w-0 px-sheet pt-9 pb-12 max-wide:px-10 max-phone:px-4 max-phone:pt-5"
          [attr.aria-label]="current()?.label"
        >
          <div class="max-w-story text-ui leading-relaxed text-charcoal">
            @if (capability(); as cap) {
              <header class="mb-6">
                <h2 class="m-0 font-mono text-headline text-ink">
                  {{ cap.capability }}
                </h2>
                <p class="m-0 mt-1 text-label text-mist">
                  <span class="font-mono">{{ capabilityFile() }}</span>
                  · {{ capabilitySummary() }}
                </p>
              </header>
              <div class="flex flex-col gap-4">
                @for (requirement of cap.requirements; track requirement.ref) {
                  <app-requirement-card
                    [requirement]="requirement"
                    [options]="options()"
                    [framed]="true"
                    [openRef]="refs.ref()"
                    [backlinks]="backlinks()"
                    (openReference)="open($event)"
                    (copyReference)="copy($event)"
                    (reveal)="refs.reveal($event)"
                  />
                } @empty {
                  <p class="m-0 text-mist">This spec has no requirements.</p>
                }
              </div>
            } @else if (document(); as doc) {
              @for (section of doc.sections; track section.ref) {
                <app-doc-section
                  [section]="section"
                  [options]="options()"
                  [openRef]="refs.ref()"
                  [copyable]="true"
                  [backlinks]="backlinks()"
                  (openReference)="open($event)"
                  (copyReference)="copy($event)"
                  (reveal)="refs.reveal($event)"
                />
              }
            }
          </div>
        </article>
      </section>
    }
  `,
})
export class SpecTabComponent {
  readonly version = inject(VersionStore);
  readonly refs = inject(ReferenceService);
  readonly #router = inject(Router);
  readonly #toasts = inject(Toasts);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly entries = computed<readonly SpecEntry[]>(() => {
    const openspec = this.version.index()?.openspec;
    return openspec === undefined ? [] : specEntries(openspec);
  });
  readonly firstCapability = computed(() =>
    this.entries().findIndex((e) => e.kind === 'capability'),
  );

  /** The document shown: the one `?at=` falls in, else the first. */
  readonly current = computed((): SpecEntry | undefined => {
    const entries = this.entries();
    const at = this.refs.at();
    const wanted = at === null ? undefined : entryOf(at);
    return entries.find((e) => e.ref === wanted) ?? entries[0];
  });

  readonly capability = computed(() => {
    const ref = this.current()?.ref;
    const spec = this.version
      .index()
      ?.openspec?.specs.find((s) => `spec:${s.capability}` === ref);
    return spec === undefined ? null : capabilityView(spec);
  });
  readonly capabilityFile = computed(
    () => `specs/${this.capability()?.capability ?? ''}/spec.md`,
  );
  readonly capabilitySummary = computed(() => {
    const requirements = this.capability()?.requirements ?? [];
    const counts = new Map<string, number>();
    for (const r of requirements)
      counts.set(r.operation, (counts.get(r.operation) ?? 0) + 1);
    return [
      `${requirements.length} ${requirements.length === 1 ? 'requirement' : 'requirements'}`,
      ...[...counts].map(([op, n]) => `${n} ${op}`),
    ].join(' · ');
  });

  readonly document = computed(() => {
    const ref = this.current()?.ref;
    const doc = this.version
      .index()
      ?.openspec?.documents.find((d) => `openspec:${d.name}` === ref);
    return doc === undefined ? null : docView(doc);
  });

  /** `asset:` images load from the version shown. */
  readonly options = computed<MarkdownOptions>(() => {
    const id = this.version.id() ?? '';
    const n = this.version.number() ?? 0;
    return {
      assetUrl: (path) => apiPaths.versionFile(id, n, `assets/${path}`),
    };
  });

  /** The back-links of a target in this version, each asked once. */
  readonly backlinks = computed(() => {
    const index = this.version.index();
    const cache = new Map<string, readonly BacklinkRow[]>();
    return (ref: string): readonly BacklinkRow[] => {
      if (index === null) return [];
      const known = cache.get(ref);
      if (known !== undefined) return known;
      const rows = backlinkRowsOf(index, ref);
      cache.set(ref, rows);
      return rows;
    };
  });

  /** The `?at=` already scrolled to, so a re-render does not scroll again. */
  #shown: string | null = null;

  constructor() {
    // On phones the side list is a row that scrolls sideways: keep the current document in it.
    afterRenderEffect(() => {
      this.current();
      const nav = this.#host.nativeElement.querySelector('nav');
      const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
      if (nav == null || item == null || nav.scrollWidth <= nav.clientWidth)
        return;
      const left = item.offsetLeft - nav.offsetLeft;
      if (
        left < nav.scrollLeft ||
        left + item.offsetWidth > nav.scrollLeft + nav.clientWidth
      )
        nav.scrollLeft = left - 12;
    });
    afterRenderEffect(() => {
      const at = this.refs.at();
      const index = this.version.index();
      this.current();
      if (at === null || index === null || at === this.#shown) return;
      this.#shown = at;
      const target = resolveReference(index, at);
      if (
        !target.ok ||
        target.value.kind === 'document' ||
        target.value.kind === 'spec'
      )
        return;
      this.#reveal(target.value.ref);
    });
  }

  iconOf(entry: SpecEntry): IconName {
    return ENTRY_ICONS[entry.ref] ?? 'spec';
  }

  /** Shows a document of the side list (`?at=` its reference, so the view is a link). */
  show(entry: SpecEntry): void {
    this.#shown = entry.ref;
    void this.#router.navigate([], {
      queryParams: { at: entry.ref },
      queryParamsHandling: 'merge',
    });
  }

  open(request: PaneContentOutputs['openReference']): void {
    this.refs.open(request.ref, request.event);
  }

  async copy(ref: string): Promise<void> {
    this.#toasts.show(
      (await this.refs.copy(ref))
        ? `Copied ${ref}`
        : 'The browser did not allow copying.',
    );
  }

  /** Scrolls to a target and lets the highlighter fade from it (no motion under reduced motion). */
  #reveal(ref: string): void {
    const element = this.#host.nativeElement.querySelector<HTMLElement>(
      `[data-cb-target="${CSS.escape(ref)}"]`,
    );
    if (element === null) return;
    const still =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof element.scrollIntoView === 'function')
      element.scrollIntoView({
        block: 'center',
        behavior: still ? 'auto' : 'smooth',
      });
    if (still || typeof element.animate !== 'function') return;
    element.animate(
      [
        { backgroundColor: 'var(--color-mark)' },
        { backgroundColor: 'transparent' },
      ],
      { duration: FLASH_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
  }
}
