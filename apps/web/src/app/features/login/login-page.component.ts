import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';

import {
  safeNext,
  SessionStore,
  waitText,
  withoutLoginCode,
  type LoginFailure,
} from '../../data/session.store';
import { AppBarComponent } from '../../shared/app-bar.component';
import { ButtonDirective } from '../../shared/button.directive';
import { FieldDirective } from '../../shared/field.directive';
import { IconComponent } from '../../shared/icon.component';
import { ShortcutRegistry } from '../../shared/shortcuts';

/**
 * The login page (`/login?next=`, add-web 2.1): the passphrase only (the web's comments are signed "Owner"). After
 * logging in it opens the page first asked for; it says when the passphrase was wrong or when to try again. With
 * `?code=` (a one-time code from `changebook open`, add-agent-portability D3) it takes the code out of the address
 * bar and logs in with it at once; the passphrase form stays for a code that was used or expired.
 */
@Component({
  selector: 'app-login-page',
  imports: [
    AppBarComponent,
    ButtonDirective,
    FieldDirective,
    FormField,
    FormRoot,
    IconComponent,
  ],
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    <app-app-bar (keys)="shortcuts.showHelp()" />
    <main class="grid flex-1 place-items-center px-4 pb-24">
      <form
        [formRoot]="loginForm"
        class="sheet w-full max-w-90 px-8 pt-7 pb-8 max-phone:px-5"
        aria-labelledby="login-title"
      >
        <span
          class="mb-5 grid size-9 place-items-center rounded-control bg-inset text-graphite"
        >
          <app-icon name="lock" />
        </span>
        <h1 id="login-title" class="m-0 text-display text-ink">Log in</h1>
        <p class="mt-1.5 mb-6 text-note text-mist">
          The passphrase of this changebook. Your comments are signed Owner.
        </p>
        <label
          for="passphrase"
          class="mb-1.5 block text-label font-medium text-graphite"
          >Passphrase</label
        >
        <input
          id="passphrase"
          type="password"
          appField
          autocomplete="current-password"
          class="w-full"
          [formField]="loginForm.passphrase"
          [attr.aria-invalid]="message() !== null"
          aria-describedby="login-message"
        />
        <p
          id="login-message"
          class="mt-2 mb-0 min-h-5 text-label text-del-text"
          role="alert"
        >
          {{ message() }}
        </p>
        <button
          type="submit"
          appButton
          variant="primary"
          class="mt-3 w-full"
          [disabled]="busy() || waiting()"
        >
          {{ busy() ? 'Logging in…' : 'Log in' }}
        </button>
      </form>
    </main>
  `,
})
export class LoginPageComponent implements OnInit {
  readonly #session = inject(SessionStore);
  readonly #router = inject(Router);
  readonly shortcuts = inject(ShortcutRegistry);

  readonly #document = inject(DOCUMENT);

  /** The page first asked for (`?next=`). */
  readonly next = input<string>();
  /** A one-time login code (`?code=`). */
  readonly code = input<string>();

  readonly model = signal({ passphrase: '' });
  readonly failure = signal<LoginFailure | null>(null);
  readonly busy = signal(false);

  readonly loginForm = form(
    this.model,
    (path) => {
      required(path.passphrase, { message: 'Enter the passphrase.' });
    },
    {
      submission: {
        action: async () => {
          await this.#login();
          return undefined;
        },
        onInvalid: () =>
          this.failure.set({ kind: 'other', message: 'Enter the passphrase.' }),
      },
    },
  );

  readonly waiting = computed(() => this.failure()?.kind === 'rate-limited');
  readonly message = computed(() => {
    const failure = this.failure();
    if (failure === null) return null;
    switch (failure.kind) {
      case 'wrong':
        return 'That passphrase is not right.';
      case 'code-refused':
        return 'That login link was used or has expired. Run changebook open again, or enter the passphrase.';
      case 'rate-limited':
        return `Too many attempts. Try again in ${waitText(failure.retryAfterSeconds)}.`;
      case 'other':
        return failure.message;
    }
  });

  ngOnInit(): void {
    const code = this.code();
    if (code === undefined || code === '') return;
    const view = this.#document.defaultView;
    view?.history.replaceState(
      view.history.state,
      '',
      withoutLoginCode(view.location.href),
    );
    void this.#login({ code });
  }

  async #login(code?: { readonly code: string }): Promise<void> {
    this.busy.set(true);
    const result = await this.#session.login(code ?? this.model().passphrase);
    this.busy.set(false);
    if (!result.ok) {
      this.failure.set(
        code !== undefined && result.error.kind === 'wrong'
          ? { kind: 'code-refused' }
          : result.error,
      );
      if (result.error.kind === 'rate-limited')
        setTimeout(
          () => this.failure.set(null),
          result.error.retryAfterSeconds * 1000,
        );
      return;
    }
    await this.#router.navigateByUrl(safeNext(this.next()));
  }
}
