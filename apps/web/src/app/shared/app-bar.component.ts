import { Component, inject, Injector, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ServerVersion } from '../data/server-version';
import { AvatarComponent } from './avatar.component';
import { IconComponent } from './icon.component';
import { KeyDirective } from './key.directive';

/** A step of the breadcrumb: a link, or the current page (no link). */
export interface Crumb {
  readonly label: string;
  readonly link?: string;
  readonly queryParams?: Readonly<Record<string, string>>;
  /** Hidden on phones (the repo). */
  readonly wide?: boolean;
}

/**
 * The app bar (add-web D3): the notebook's spine, the one dark surface. The wordmark (home), the breadcrumb, the
 * version of the changebook (it opens the changelog), the keys button (`?`) and the session's avatar with logging
 * out.
 */
@Component({
  selector: 'app-app-bar',
  imports: [AvatarComponent, IconComponent, KeyDirective, RouterLink],
  host: {
    class:
      'flex h-12 items-center gap-4 bg-ink px-6 text-button text-bar-text max-phone:gap-2.5 max-phone:px-3.5',
    role: 'banner',
  },
  template: `
    <a
      routerLink="/"
      class="inline-flex items-center gap-2.25 text-wordmark text-paper no-underline"
    >
      <svg
        class="size-4.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linejoin="round"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M12 7.5a3 3 0 0 0-3-3H3v14h6.5a2.5 2.5 0 0 1 2.5 2.5" />
        <path d="M12 7.5a3 3 0 0 1 3-3h6v14h-6.5a2.5 2.5 0 0 0-2.5 2.5z" />
        <path d="M15.5 9h2.5M15.5 12.5h2.5" />
      </svg>
      changebook
    </a>
    @if (crumbs().length > 0) {
      <nav
        class="flex min-w-0 items-center gap-2 text-bar-muted"
        aria-label="Breadcrumb"
      >
        @for (crumb of crumbs(); track $index) {
          <span
            class="text-bar-rule"
            [class.max-phone:hidden]="crumb.wide"
            aria-hidden="true"
            >/</span
          >
          @if (crumb.link !== undefined) {
            <a
              [routerLink]="crumb.link"
              [queryParams]="crumb.queryParams"
              class="truncate text-bar-text no-underline hover:text-paper"
              [class.max-phone:hidden]="crumb.wide"
              >{{ crumb.label }}</a
            >
          } @else {
            <span class="truncate" aria-current="page">{{ crumb.label }}</span>
          }
        }
      </nav>
    }
    <span class="flex-1"></span>
    @if (version(); as running) {
      <button
        type="button"
        class="rounded-small border-0 bg-transparent px-1.5 py-1 font-mono text-label text-bar-muted hover:bg-paper/8 hover:text-paper max-phone:hidden"
        [attr.aria-label]="'changebook v' + running + ': the changelog'"
        title="Changelog"
        (click)="openChangelog(running)"
      >
        v{{ running }}
      </button>
    }
    <button
      type="button"
      class="inline-flex items-center gap-1.5 rounded-small border-0 bg-transparent px-1.5 py-1 text-label text-bar-muted hover:bg-paper/8 hover:text-paper max-phone:hidden"
      aria-keyshortcuts="?"
      (click)="keys.emit()"
    >
      Keys <kbd appKey tone="bar">?</kbd>
    </button>
    @if (name(); as who) {
      <button
        type="button"
        class="group inline-flex items-center gap-2 rounded-pill border-0 bg-transparent p-0.5 pr-2 text-label text-bar-muted hover:bg-paper/8 hover:text-paper"
        [attr.aria-label]="'Log out (' + who + ')'"
        [title]="'Signed in as ' + who + ' · Log out'"
        (click)="logout.emit()"
      >
        <app-avatar [name]="who" />
        <app-icon
          name="logout"
          class="size-3.5 opacity-70 group-hover:opacity-100"
        />
      </button>
    }
  `,
})
export class AppBarComponent {
  readonly crumbs = input<readonly Crumb[]>([]);
  /** The session's name, or null on the login page. */
  readonly name = input<string | null>(null);

  readonly keys = output();
  readonly logout = output();

  readonly version = inject(ServerVersion).version;
  readonly #injector = inject(Injector);

  /** The changelog, loaded on first use (it is not part of the first page's bundle). */
  openChangelog(version: string): void {
    void import('./changelog-dialog.component').then((m) =>
      m.openChangelogDialog(this.#injector, version),
    );
  }
}
