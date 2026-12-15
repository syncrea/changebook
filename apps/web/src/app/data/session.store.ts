import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { err, ok, type Result } from '@changebook/format/contract';
import { apiPaths, sessionAnswerSchema } from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';

import { ApiClient, type RequestFailure } from './request';

/** Why a login failed: a wrong passphrase, a used or expired login code, too many attempts (with the wait), or anything else. */
export type LoginFailure =
  | { readonly kind: 'wrong' }
  | { readonly kind: 'code-refused' }
  | { readonly kind: 'rate-limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'other'; readonly message: string };

/** The login failure of a failed `POST /api/session`. */
export const loginFailureOf = (failure: RequestFailure): LoginFailure => {
  if (failure.status === 429)
    return {
      kind: 'rate-limited',
      retryAfterSeconds: failure.retryAfterSeconds ?? 60,
    };
  if (failure.status === 401) return { kind: 'wrong' };
  return { kind: 'other', message: failure.message };
};

/** "10 minutes", "1 minute", "45 seconds": how long to wait, rounded up to minutes from one minute on. */
export const waitText = (seconds: number): string => {
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
};

/** The query parameter of a one-time login code (`changebook open`, add-agent-portability D3). */
export const LOGIN_CODE_PARAM = 'code';

/**
 * The address without its login code, to put in place of the address bar's (`history.replaceState`): the code is
 * used once, and should stay in neither the history nor a bookmark. Other parameters and the hash stay.
 */
export const withoutLoginCode = (href: string): string => {
  const url = new URL(href);
  url.searchParams.delete(LOGIN_CODE_PARAM);
  return url.href;
};

/**
 * Where to go after logging in: the page first asked for when it is a path of this app, the list otherwise
 * (never another origin: `//host`, `https:`, `/\host`).
 */
export const safeNext = (next: string | null | undefined): string =>
  typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/';

interface SessionState {
  /** `unknown` until the server was asked. */
  readonly state: 'unknown' | 'signed-in' | 'signed-out';
  /** The session's name ("Owner"). */
  readonly name: string | null;
}

/**
 * The session (add-web 2.1): asked once (`GET /api/session`), logged in with the passphrase, logged out. A 401
 * from any other request ends it and sends the person to the login page, back to where they were afterwards.
 */
export const SessionStore = signalStore(
  { providedIn: 'root' },
  withState<SessionState>({ state: 'unknown', name: null }),
  withMethods((store, api = inject(ApiClient), router = inject(Router)) => ({
    /** Whether there is a session; asks the server the first time. */
    async ensure(): Promise<boolean> {
      if (store.state() === 'unknown') {
        const answer = await api.get(apiPaths.session, sessionAnswerSchema);
        patchState(
          store,
          answer.ok
            ? { state: 'signed-in', name: answer.value.name }
            : { state: 'signed-out', name: null },
        );
      }
      return store.state() === 'signed-in';
    },

    /** Logs in with the passphrase, or with a one-time login code (`{ code }`). */
    async login(
      credential: string | { readonly code: string },
    ): Promise<Result<void, LoginFailure>> {
      const answer = await api.act(
        'POST',
        apiPaths.session,
        typeof credential === 'string'
          ? { passphrase: credential }
          : { code: credential.code },
      );
      if (!answer.ok) return err(loginFailureOf(answer.error));
      patchState(store, { state: 'unknown' });
      await this.ensure();
      return ok(undefined);
    },

    /** Logs out (the caller asks first when drafts would be left) and goes to the login page. */
    async logout(): Promise<void> {
      await api.act('DELETE', apiPaths.session);
      patchState(store, { state: 'signed-out', name: null });
      await router.navigateByUrl('/login');
    },

    /** The server said the session is gone: to the login page, and back here afterwards. */
    ended(): void {
      patchState(store, { state: 'signed-out', name: null });
      const here = router.url;
      if (!here.startsWith('/login'))
        void router.navigate(['/login'], { queryParams: { next: here } });
    },
  })),
  withHooks({
    onInit(store, api = inject(ApiClient)) {
      api.unauthorized
        .pipe(takeUntilDestroyed())
        .subscribe(() => store.ended());
    },
  }),
);
