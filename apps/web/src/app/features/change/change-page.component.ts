import { Dialog } from '@angular/cdk/dialog';
import { CdkPortalOutlet } from '@angular/cdk/portal';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  numberAttribute,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { phaseOf } from '@changebook/format';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { ReferenceService } from '../../data/reference.service';
import {
  backlinkRowsOf,
  CHANGE_TABS,
  fileOf,
  paneHeadingOf,
  parsedOf,
} from '../../data/references';
import { SessionStore } from '../../data/session.store';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { AppBarComponent, type Crumb } from '../../shared/app-bar.component';
import { ButtonDirective } from '../../shared/button.directive';
import { DockedThreadsComponent } from '../../shared/comments/docked-threads.component';
import { THREAD_DOCK } from '../../shared/diff/thread-dock';
import { CommentLayerComponent } from '../../shared/comments/comment-layer.component';
import { injectReviewFlow } from '../../shared/comments/review-flow';
import {
  ConfirmDialogComponent,
  type ConfirmData,
} from '../../shared/confirm-dialog.component';
import { openDialog } from '../../shared/dialog';
import { RailSlot } from '../../shared/rail-slot';
import { ShortcutRegistry, type Shortcut } from '../../shared/shortcuts';
import { observeScrolledOut } from '../../shared/sticky-bar';
import { Toasts } from '../../shared/toasts';
import { ChangeBarComponent } from './change-bar.component';
import {
  ChangeHeaderComponent,
  type ChangeFacts,
} from './change-header.component';
import { tabItems, versionItems, workColumns } from './change-view';
import { ContextPaneComponent } from './context-pane.component';
import {
  DeleteChangeDialogComponent,
  type DeleteChangeData,
} from './delete-change-dialog.component';
import { OlderVersionNoticeComponent } from './older-version-notice.component';
import { clampPaneWidth, PANE_WIDTH_KEY, storedPaneWidth } from './pane-width';

const TAB_NAMES = {
  walkthrough: 'Walkthrough',
  changes: 'Changes',
  spec: 'Spec',
  feedback: 'Feedback',
} as const;

/**
 * The change view's frame (`/c/:id`, `/c/:id/v/:n`, add-web D2, D3): the app bar, the header, the sticky bar
 * (tabs, Comment; `with-bar` sets its height `--bar-h` for every sticky part below it), the tab (a child
 * route chosen by `?tab=`), the step rail's column (`RailSlot`), and the context pane for `?ref=`. It owns the
 * stores of the change (route providers) and the keys `c`, `v`, `1`–`4` and Esc for the pane and comment mode.
 */
@Component({
  selector: 'app-change-page',
  providers: [{ provide: THREAD_DOCK, useValue: DockedThreadsComponent }],
  imports: [
    AppBarComponent,
    ButtonDirective,
    CdkPortalOutlet,
    ChangeBarComponent,
    ChangeHeaderComponent,
    CommentLayerComponent,
    ContextPaneComponent,
    OlderVersionNoticeComponent,
    RouterLink,
    RouterOutlet,
  ],
  host: {
    class: 'with-bar block min-h-dvh',
    '[attr.data-commenting]': 'mode.on() ? "" : null',
  },
  template: `
    <app-app-bar
      [crumbs]="crumbs()"
      [name]="session.name()"
      (keys)="shortcuts.showHelp()"
      (logout)="logout()"
    />
    @if (change.deleted()) {
      <main class="mx-auto max-w-140 px-4 pt-20 text-center" role="status">
        <h1 class="m-0 text-headline text-ink">This change was deleted</h1>
        <p class="mt-2 mb-6 text-ui text-mist">
          It and all its versions and threads are gone from the server.
        </p>
        <a appButton routerLink="/">Back to the changes</a>
      </main>
    } @else if (failure(); as message) {
      <main class="mx-auto max-w-140 px-4 pt-20 text-center" role="alert">
        <h1 class="m-0 text-headline text-ink">{{ message }}</h1>
        <p class="mt-2 mb-6 text-ui text-mist">
          Check the link, or pick the change from the list.
        </p>
        <a appButton routerLink="/">Back to the changes</a>
      </main>
    } @else if (header(); as head) {
      <app-change-header
        [bundleId]="id()"
        [title]="head.title"
        [status]="head.status"
        [phase]="head.phase"
        [latestPhase]="head.latestPhase"
        [facts]="head.facts"
        [version]="head.version"
        [latest]="head.latest"
        [versions]="versions()"
        [approved]="head.approved"
        (approve)="approve()"
        (deleteChange)="confirmDelete()"
      />
      <app-change-bar
        [title]="head.title"
        [status]="head.status"
        [phase]="head.latestPhase"
        [tabs]="tabs()"
        [tab]="refs.tab()"
        [commenting]="mode.on()"
        [drafts]="threads.drafts().length"
        [revealed]="headerOut()"
        (commentToggle)="mode.toggle()"
      />
      @if (head.version < head.latest) {
        <app-older-version-notice
          class="mx-gutter mt-4 max-phone:mx-4"
          [bundleId]="id()"
          [version]="head.version"
          [latest]="head.latest"
        />
      }
      <main
        class="grid grid-cols-(--cols-narrow) items-start gap-5 px-gutter pt-5 pb-24 wide:grid-cols-(--cols-wide) max-phone:block max-phone:px-0 max-phone:pt-3"
        [style.--cols-wide]="columns().wide"
        [style.--cols-narrow]="columns().narrow"
      >
        @if (refs.tab() === 'walkthrough') {
          <nav
            class="sticky top-bar-5 z-10 max-phone:hidden"
            aria-label="Steps"
          >
            <ng-template [cdkPortalOutlet]="rail.content()" />
          </nav>
        }
        <div class="min-w-0">
          <router-outlet />
        </div>
        @if (pane(); as p) {
          <app-context-pane
            [reference]="p.reference"
            [parsed]="p.parsed"
            [heading]="p.heading"
            [backlinks]="p.backlinks"
            [index]="p.index"
            [files]="fileParts.files()"
            [bundleId]="id()"
            [version]="head.version"
            [threads]="threads.placed()"
            (closePane)="refs.close()"
            (copyReference)="copy($event)"
            (openInTab)="refs.openInTab($event)"
            (reveal)="refs.reveal($event)"
            (openReference)="refs.open($event.ref, $event.event)"
            (widthChange)="resizePane($event)"
          />
        }
      </main>
      @if (pane()) {
        <div
          class="fixed inset-0 z-25 hidden bg-scrim max-phone:block"
          aria-hidden="true"
          (click)="refs.close()"
        ></div>
      }
      <app-comment-layer />
    } @else {
      <p class="px-gutter pt-8 text-ui text-mist" role="status">
        Loading the change…
      </p>
    }
  `,
})
export class ChangePageComponent {
  readonly change = inject(ChangeStore);
  readonly version = inject(VersionStore);
  readonly fileParts = inject(FilePartsStore);
  readonly threads = inject(ThreadsStore);
  readonly mode = inject(CommentModeStore);
  readonly rail = inject(RailSlot);
  readonly refs = inject(ReferenceService);
  readonly session = inject(SessionStore);
  readonly shortcuts = inject(ShortcutRegistry);
  readonly #dialog = inject(Dialog);
  readonly #router = inject(Router);
  readonly #toasts = inject(Toasts);
  readonly #title = inject(Title);

  /** The change's id (`:id`). */
  readonly id = input.required<string>();
  /** The version asked for (`:n`); the latest without one. */
  readonly n = input(undefined, { transform: numberAttribute });

  private readonly headerPart = viewChild(ChangeHeaderComponent);
  private readonly headerElement = viewChild(ChangeHeaderComponent, {
    read: ElementRef,
  });
  /** The header has scrolled out: the sticky bar shows the title. */
  readonly headerOut = observeScrolledOut(
    () => this.headerElement()?.nativeElement as Element | undefined,
  );
  readonly paneWidth = signal<number | null>(
    storedPaneWidth(localStorage.getItem(PANE_WIDTH_KEY)),
  );

  /** The version shown: the URL's, or the latest. */
  readonly shown = computed(() => {
    const n = this.n();
    return n !== undefined && Number.isInteger(n) && n > 0
      ? n
      : this.change.latest();
  });

  readonly failure = computed(() => {
    const error = this.change.error() ?? this.version.error();
    if (error === null) return null;
    return error.status === 404
      ? 'There is no such change or version.'
      : error.message;
  });

  readonly header = computed(() => {
    const detail = this.change.detail();
    const bundle = this.version.bundle();
    const shown = this.shown();
    if (detail === null || bundle === null || shown === null) return null;
    const facts: ChangeFacts = {
      author: bundle.author,
      repo: bundle.repo.name,
      branch: bundle.repo.branch ?? null,
      additions: bundle.files.reduce((sum, f) => sum + (f.additions ?? 0), 0),
      deletions: bundle.files.reduce((sum, f) => sum + (f.deletions ?? 0), 0),
      openThreads: this.threads.open().length,
    };
    return {
      title: bundle.title,
      status: detail.status,
      phase: phaseOf(bundle),
      latestPhase: detail.phase ?? 'build',
      facts,
      version: bundle.version,
      latest: detail.latestVersion,
      approved: detail.approvedVersion === bundle.version,
    };
  });

  readonly versions = computed(() => {
    const detail = this.change.detail();
    return detail === null ? [] : versionItems(detail);
  });
  readonly tabs = computed(() =>
    tabItems(this.version.index(), this.threads.open().length),
  );

  readonly crumbs = computed<readonly Crumb[]>(() => {
    const repo = this.version.bundle()?.repo.name;
    return [
      ...(repo === undefined
        ? []
        : [{ label: repo, link: '/', queryParams: { repo }, wide: true }]),
      { label: 'Changes', link: '/' },
    ];
  });

  readonly pane = computed(() => {
    const reference = this.refs.ref();
    const index = this.version.index();
    if (reference === null || index === null) return null;
    const parsed = parsedOf(reference);
    const heading = paneHeadingOf(index, reference);
    if (parsed === undefined || heading === undefined) return null;
    return {
      reference,
      parsed,
      heading,
      index,
      backlinks: backlinkRowsOf(index, reference),
      file: fileOf(index, reference),
    };
  });

  readonly columns = computed(() =>
    workColumns(this.refs.tab(), this.pane() !== null, this.paneWidth()),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.change.open(id));
    });
    effect(() => {
      const id = this.id();
      const shown = this.shown();
      if (shown === null) return;
      untracked(() => {
        void this.version.open(id, shown);
        void this.threads.load(id, shown);
      });
    });
    // The pane's file (a diff, a whole file) loads when the pane shows it (lean-version-index D7).
    effect(() => {
      const file = this.pane()?.file;
      if (file !== undefined) untracked(() => void this.fileParts.load(file));
    });
    effect(() => {
      const title = this.version.bundle()?.title;
      this.#title.setTitle(
        title === undefined ? 'changebook' : `${title} · changebook`,
      );
    });
    effect(() => {
      const announced = this.change.announced();
      if (announced === null) return;
      untracked(() => this.#announce(announced));
    });
    this.shortcuts.register(this.#keys());
  }

  /** Opens "Review and send" with Approve picked (D9: approving works with or without drafts, from the header). */
  readonly #review = injectReviewFlow();

  approve(): Promise<void> {
    return this.#review('approve');
  }

  async confirmDelete(): Promise<void> {
    const detail = this.change.detail();
    if (detail === null) return;
    const ref = openDialog<
      boolean,
      DeleteChangeData,
      DeleteChangeDialogComponent
    >(this.#dialog, DeleteChangeDialogComponent, {
      id: detail.id,
      title: detail.title,
      versions: detail.versions.length,
      openThreads: detail.openThreads,
    });
    if ((await firstValueFrom(ref.closed)) !== true) return;
    const answer = await this.change.remove();
    if (!answer.ok) {
      this.#toasts.show(answer.error.message);
      return;
    }
    await this.#router.navigateByUrl('/');
    this.#toasts.show(`Deleted “${detail.title}”.`);
  }

  async logout(): Promise<void> {
    const drafts = this.threads.drafts().length;
    if (drafts > 0) {
      const ref = openDialog<boolean, ConfirmData, ConfirmDialogComponent>(
        this.#dialog,
        ConfirmDialogComponent,
        {
          title: 'Log out with drafts?',
          text: `${drafts === 1 ? 'One draft comment is' : `${drafts} draft comments are`} not sent yet; drafts belong to this session and are lost when you log out.`,
          confirm: 'Log out',
          danger: true,
        },
      );
      if ((await firstValueFrom(ref.closed)) !== true) return;
    }
    await this.session.logout();
  }

  async copy(ref: string): Promise<void> {
    this.#toasts.show(
      (await this.refs.copy(ref))
        ? `Copied ${ref}`
        : 'The browser did not allow copying.',
    );
  }

  resizePane(width: number | null): void {
    const clamped =
      width === null ? null : clampPaneWidth(width, window.innerWidth);
    this.paneWidth.set(clamped);
    if (clamped === null) localStorage.removeItem(PANE_WIDTH_KEY);
    else localStorage.setItem(PANE_WIDTH_KEY, String(clamped));
  }

  #announce(version: number): void {
    const shown = this.header()?.version ?? version - 1;
    const publisher =
      this.change.versions().find((v) => v.version === version)?.publisher ??
      'an agent';
    this.#toasts.show(`v${version} by ${publisher}`, [
      {
        label: 'What changed',
        run: () =>
          void this.#router.navigate([
            '/c',
            this.id(),
            'compare',
            shown,
            version,
          ]),
      },
      {
        label: `Go to v${version}`,
        run: () => void this.#router.navigate(['/c', this.id(), 'v', version]),
      },
    ]);
    this.change.dismissAnnounced();
  }

  #keys(): readonly Shortcut[] {
    return [
      {
        key: 'c',
        label: 'Comment mode on or off',
        group: 'Change',
        run: () => this.mode.toggle(),
      },
      {
        key: 'v',
        label: 'Pick a version',
        group: 'Change',
        run: () => this.headerPart()?.openVersions(),
      },
      ...CHANGE_TABS.map((tab, i) => ({
        key: String(i + 1),
        label: `The ${TAB_NAMES[tab]} tab`,
        group: 'Change',
        run: () => this.refs.showTab(tab),
      })),
      {
        key: 'Escape',
        label: 'Close the pane, then leave comment mode',
        group: 'Change',
        priority: 20,
        run: () => {
          if (this.refs.ref() === null) return false;
          this.refs.close();
          return true;
        },
      },
      {
        key: 'Escape',
        label: 'Close the pane, then leave comment mode',
        group: 'Change',
        priority: 10,
        run: () => {
          if (!this.mode.on()) return false;
          this.mode.set(false);
          return true;
        },
      },
    ];
  }
}
