import type { Routes } from '@angular/router';

import { authGuard } from './data/auth.guard';

const changeRoutes = () =>
  import('./features/change/change.routes').then((m) => m.changeRoutes);

/** The pages (add-web D2): `/login`, `/`, `/c/:id`, `/c/:id/v/:n`, `/c/:id/compare/:a/:b`. */
export const appRoutes: Routes = [
  {
    path: 'login',
    loadComponent: () =>
      import('./features/login/login-page.component').then(
        (m) => m.LoginPageComponent,
      ),
  },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/changes/change-list-page.component').then(
            (m) => m.ChangeListPageComponent,
          ),
      },
      {
        path: 'c/:id/compare/:a/:b',
        loadComponent: () =>
          import('./features/compare/compare-page.component').then(
            (m) => m.ComparePageComponent,
          ),
      },
      { path: 'c/:id/v/:n', loadChildren: changeRoutes },
      { path: 'c/:id', loadChildren: changeRoutes },
    ],
  },
  { path: '**', redirectTo: '' },
];
