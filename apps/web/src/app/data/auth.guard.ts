import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';

import { SessionStore } from './session.store';

/** Lets a page open with a session; without one, to the login page with the page asked for as `next`. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  return (await session.ensure())
    ? true
    : router.createUrlTree(['/login'], { queryParams: { next: state.url } });
};
