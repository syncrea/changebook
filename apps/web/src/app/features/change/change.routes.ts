import type { CanMatchFn, Routes } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { tabOf, type ChangeTab } from '../../data/references';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { RailSlot } from '../../shared/rail-slot';

/** Matches the tab child whose `?tab=` is shown (the walkthrough without one). */
const tabIs =
  (tab: ChangeTab): CanMatchFn =>
  (_route, _segments, snapshot) =>
    tabOf(snapshot.queryParamMap.get('tab')) === tab;

/** The tabs of the change view (D2: `?tab=walkthrough|changes|spec|feedback`), each a routed container. */
const tabs: Routes = [
  {
    path: '',
    canMatch: [tabIs('changes')],
    loadComponent: () =>
      import('../code/changes-tab.component').then(
        (m) => m.ChangesTabComponent,
      ),
  },
  {
    path: '',
    canMatch: [tabIs('spec')],
    loadComponent: () =>
      import('../spec/spec-tab.component').then((m) => m.SpecTabComponent),
  },
  {
    path: '',
    canMatch: [tabIs('feedback')],
    loadComponent: () =>
      import('../feedback/feedback-tab.component').then(
        (m) => m.FeedbackTabComponent,
      ),
  },
  {
    path: '',
    loadComponent: () =>
      import('../walkthrough/walkthrough-tab.component').then(
        (m) => m.WalkthroughTabComponent,
      ),
  },
];

/** The stores of one change view, made afresh for each change page (shared by its tabs and the pane). */
const changeProviders = [
  ChangeStore,
  VersionStore,
  FilePartsStore,
  ThreadsStore,
  CommentModeStore,
  RailSlot,
];

const changePage = () =>
  import('./change-page.component').then((m) => m.ChangePageComponent);

/**
 * The change page (`/c/:id`, `/c/:id/v/:n`) with its stores and tabs, loaded with the page so the stores and
 * the contract's schemas they parse with stay out of the first page's bundle.
 */
export const changeRoutes: Routes = [
  {
    path: '',
    providers: changeProviders,
    loadComponent: changePage,
    children: tabs,
  },
];
