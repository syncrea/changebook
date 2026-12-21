import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  effect,
  inject,
  Injector,
  untracked,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { listenForImageButtons } from './shared/figure/figure';
import { followKeyboard } from './shared/keyboard';
import { ShortcutRegistry } from './shared/shortcuts';
import { ToastStackComponent } from './shared/toast-stack.component';
import { Toasts } from './shared/toasts';

/** The root: the page, the toasts, the list of keys (`?`), and images of rendered Markdown viewed large. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ToastStackComponent],
  template: `
    <router-outlet />
    <app-toast-stack
      [toasts]="toasts.toasts()"
      (act)="$event.action.run(); toasts.dismiss($event.toast.id)"
      (dismiss)="toasts.dismiss($event)"
    />
  `,
})
export class AppComponent {
  readonly toasts = inject(Toasts);
  readonly #shortcuts = inject(ShortcutRegistry);
  readonly #injector = inject(Injector);

  constructor() {
    const document = inject(DOCUMENT);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(listenForImageButtons(document, this.#injector));
    destroyRef.onDestroy(followKeyboard(document));
    this.#shortcuts.register([
      {
        key: '?',
        label: 'This list of keys',
        group: 'Everywhere',
        run: () => this.#shortcuts.showHelp(),
      },
    ]);
    let seen = 0;
    effect(() => {
      const asked = this.#shortcuts.helpAsked();
      if (asked === seen) return;
      seen = asked;
      untracked(() => this.#openKeys());
    });
  }

  /** The list of keys, loaded on first use (it is not part of the first page's bundle). */
  #openKeys(): void {
    const shortcuts = this.#shortcuts.shortcuts();
    void import('./shared/keys-dialog.component').then((m) =>
      m.openKeysDialog(this.#injector, shortcuts),
    );
  }
}
