import {
  Component,
  computed,
  effect,
  inject,
  input,
  numberAttribute,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { SessionStore } from '../../data/session.store';
import { ThreadsStore } from '../../data/threads.store';
import { AppBarComponent, type Crumb } from '../../shared/app-bar.component';
import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { CompareFilesComponent } from './compare-files.component';
import { CompareNotesComponent } from './compare-notes.component';
import { ComparePickerComponent } from './compare-picker.component';
import { CompareTextsComponent } from './compare-texts.component';
import { compareFailure, comparePage, type SectionId } from './compare-view';
import { CompareStore } from './compare.store';

const SHEET =
  'sheet scroll-mt-5 px-8 pt-6 pb-7 max-phone:rounded-none max-phone:px-4 max-phone:shadow-none';

/**
 * The compare page (`/c/:id/compare/:a/:b`, add-web D2, D10): what changed from version a to b. Two pickers, then
 * the notes of the versions after a with the threads they answered, the files whose after-contents differ (a
 * notice when the base changed), the walkthrough's changed steps with their words marked, and the OpenSpec
 * change's changed documents and requirements; everything unchanged folded. A routed container: it provides and
 * fills its own `ChangeStore` (versions, title), `ThreadsStore` (the answered threads) and `CompareStore`.
 */
@Component({
  selector: 'app-compare-page',
  imports: [
    AppBarComponent,
    ButtonDirective,
    CompareFilesComponent,
    CompareNotesComponent,
    ComparePickerComponent,
    CompareTextsComponent,
    IconComponent,
    RouterLink,
  ],
  providers: [ChangeStore, ThreadsStore, CompareStore],
  host: { class: 'block min-h-dvh' },
  template: `
    <app-app-bar
      [crumbs]="crumbs()"
      [name]="session.name()"
      (keys)="shortcuts.showHelp()"
      (logout)="session.logout()"
    />
    @if (change.deleted()) {
      <main class="mx-auto max-w-140 px-4 pt-20 text-center" role="status">
        <h1 class="m-0 text-headline text-ink">This change was deleted</h1>
        <p class="mt-2 mb-6 text-ui text-mist">
          It and all its versions and threads are gone from the server.
        </p>
        <a appButton routerLink="/">Back to the changes</a>
      </main>
    } @else if (failure(); as fail) {
      <main class="mx-auto max-w-140 px-4 pt-20 text-center" role="alert">
        <h1 class="m-0 text-headline text-ink">{{ fail.title }}</h1>
        <p class="mt-2 mb-6 text-ui text-mist">{{ fail.text }}</p>
        <div class="flex flex-wrap justify-center gap-2">
          @if (fail.swapped) {
            <a
              appButton
              variant="primary"
              [routerLink]="['/c', id(), 'compare', b(), a()]"
              >Compare v{{ b() }} with v{{ a() }}</a
            >
          }
          <a appButton [routerLink]="['/c', id()]">Back to the change</a>
        </div>
      </main>
    } @else if (page(); as p) {
      <header class="px-gutter pt-7 max-phone:px-4 max-phone:pt-5">
        <div class="flex flex-wrap items-end gap-x-8 gap-y-4">
          <div class="min-w-0 flex-1 basis-96">
            <h1
              class="m-0 text-display text-balance text-ink max-phone:text-headline"
            >
              {{ p.title }}
            </h1>
            <p class="mt-1.5 mb-0 text-label font-normal text-mist">
              {{ p.facts }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-ui text-graphite">From</span>
            <app-compare-picker
              label="From"
              [version]="a()"
              [items]="p.fromItems"
            />
            <span class="text-ui text-graphite">to</span>
            <app-compare-picker
              label="To"
              [version]="b()"
              [items]="p.toItems"
            />
            <a
              appButton
              class="ml-2 max-phone:ml-0"
              [routerLink]="['/c', id(), 'v', b()]"
              >Go to v{{ b() }}</a
            >
          </div>
        </div>
        <div class="mt-5 h-px bg-crease"></div>
      </header>
      <main
        class="grid grid-cols-1 items-start gap-5 px-gutter pt-5 pb-24 wide:grid-cols-[10rem_minmax(0,60rem)] max-phone:px-0 max-phone:pt-3"
      >
        <nav
          class="sticky top-5 hidden flex-col gap-0.5 wide:flex"
          aria-label="Sections"
        >
          @for (section of p.sections; track section.id) {
            <button
              type="button"
              class="flex items-baseline justify-between gap-2 rounded-control border-0 bg-transparent px-2.5 py-1.5 text-left text-ui text-graphite hover:bg-quiet hover:text-ink"
              (click)="jump(section.id)"
            >
              {{ section.label
              }}<span class="font-mono text-caption text-mist tabular-nums">{{
                section.count
              }}</span>
            </button>
          }
        </nav>
        <div class="flex min-w-0 flex-col gap-5 max-phone:gap-3">
          <section id="notes" [class]="sheet" aria-labelledby="notes-title">
            <h2 id="notes-title" class="mt-0 mb-4 text-title text-ink">
              {{ p.notesTitle }}
            </h2>
            <app-compare-notes [notes]="p.notes" />
          </section>
          <section id="files" [class]="sheet" aria-labelledby="files-title">
            <h2 id="files-title" class="mt-0 mb-4 text-title text-ink">
              Files<span class="ml-2 font-normal text-mist">{{
                p.files.changed.length
              }}</span>
            </h2>
            @if (p.rebase; as rebase) {
              <p
                class="mt-0 mb-4 flex items-start gap-2.5 rounded-card border border-hairline bg-wash px-3.5 py-2.5 text-note text-graphite"
                role="note"
              >
                <app-icon name="branch" class="mt-0.5 size-3.5 text-mist" />
                <span
                  >Rebased: v{{ a() }} was on
                  <code class="font-mono text-code text-ink">{{
                    rebase.from
                  }}</code
                  >, v{{ b() }} is on
                  <code class="font-mono text-code text-ink">{{
                    rebase.to
                  }}</code
                  >. The files are compared after the rebase, so what the new
                  base changed shows here too.</span
                >
              </p>
            }
            <app-compare-files
              [files]="p.files.changed"
              [unchanged]="p.files.unchanged"
              [from]="a()"
              [to]="b()"
            />
          </section>
          <section
            id="walkthrough"
            [class]="sheet"
            aria-labelledby="walkthrough-title"
          >
            <h2 id="walkthrough-title" class="mt-0 mb-4 text-title text-ink">
              Walkthrough<span class="ml-2 font-normal text-mist">{{
                p.steps.changed.length
              }}</span>
            </h2>
            <app-compare-texts
              [rows]="p.steps.changed"
              [unchanged]="p.steps.unchanged"
              [from]="a()"
              [to]="b()"
              unit="paragraph"
              noun="step"
              empty="No step of the walkthrough changed."
            />
          </section>
          @if (p.hasSpec) {
            <section id="spec" [class]="sheet" aria-labelledby="spec-title">
              <h2 id="spec-title" class="mt-0 mb-4 text-title text-ink">
                Spec<span class="ml-2 font-normal text-mist">{{
                  p.spec.changed.length
                }}</span>
              </h2>
              <app-compare-texts
                [rows]="p.spec.changed"
                [unchanged]="p.spec.unchanged"
                [from]="a()"
                [to]="b()"
                unit="line"
                noun="document"
                empty="Nothing in the OpenSpec change changed."
              />
            </section>
          }
        </div>
      </main>
    } @else {
      <p class="px-gutter pt-8 text-ui text-mist" role="status">
        Comparing v{{ a() }} with v{{ b() }}…
      </p>
    }
  `,
})
export class ComparePageComponent {
  readonly change = inject(ChangeStore);
  readonly threads = inject(ThreadsStore);
  readonly compare = inject(CompareStore);
  readonly session = inject(SessionStore);
  readonly shortcuts = inject(ShortcutRegistry);
  readonly #title = inject(Title);

  readonly id = input.required<string>();
  readonly a = input.required({ transform: numberAttribute });
  readonly b = input.required({ transform: numberAttribute });

  readonly sheet = SHEET;

  /** Whether `:a` and `:b` are version numbers at all. */
  readonly valid = computed(
    () =>
      Number.isInteger(this.a()) &&
      this.a() > 0 &&
      Number.isInteger(this.b()) &&
      this.b() > 0,
  );

  readonly failure = computed(() =>
    compareFailure(
      this.change.error() ?? this.compare.error(),
      this.valid(),
      this.a(),
      this.b(),
    ),
  );

  readonly crumbs = computed<readonly Crumb[]>(() => {
    const detail = this.change.detail();
    if (detail === null) return [{ label: 'Changes', link: '/' }];
    const repo = detail.repo.name;
    return [
      { label: repo, link: '/', queryParams: { repo }, wide: true },
      { label: 'Changes', link: '/' },
      { label: detail.title, link: `/c/${this.id()}`, wide: true },
    ];
  });

  readonly page = computed(() => {
    const detail = this.change.detail();
    const comparison = this.compare.comparison();
    if (detail === null || comparison === null) return null;
    return comparePage(detail, comparison, this.threads.threads());
  });

  constructor() {
    effect(() => {
      const id = this.id();
      const a = this.a();
      const b = this.b();
      const valid = this.valid();
      untracked(() => {
        void this.change.open(id);
        if (!valid) return;
        void this.compare.open(id, a, b);
        void this.threads.load(id, b);
      });
    });
    effect(() => {
      const title = this.change.detail()?.title;
      this.#title.setTitle(
        `v${this.a()} → v${this.b()}${title === undefined ? '' : ` · ${title}`} · changebook`,
      );
    });
  }

  /** Scrolls to a section (the list beside the sheets, 1280 px and wider). */
  jump(section: SectionId): void {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(section)?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }
}
