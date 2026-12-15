import { Dialog } from '@angular/cdk/dialog';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { phaseOf, type Phase } from '@changebook/format';
import type { ReviewVerdict, Thread } from '@changebook/format/contract';
import { firstValueFrom } from 'rxjs';

import { ChangeStore } from '../../data/change.store';
import { homeTabOf, parsedOf } from '../../data/references';
import {
  openDecisions,
  placedTarget,
  ThreadsStore,
} from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { openDialog } from '../dialog';
import { Toasts } from '../toasts';
import { targetLabel } from './labels';
import {
  ReviewDialogComponent,
  type ReviewData,
  type ReviewResult,
} from './review-dialog.component';

const comments = (n: number): string =>
  n === 1 ? 'one comment' : `${n} comments`;

/** What the toast says after a review went out. */
export const sentText = (
  verdict: ReviewVerdict,
  drafts: number,
  version: number,
  phase: Phase = 'build',
): string => {
  const what = phase === 'plan' ? `the plan v${version}` : `v${version}`;
  switch (verdict) {
    case 'approve':
      return drafts === 0
        ? `Approved ${what}.`
        : `Approved ${what} with ${comments(drafts)}.`;
    case 'request-changes':
      return drafts === 0
        ? 'Requested changes.'
        : `Requested changes with ${comments(drafts)}.`;
    case 'comment':
      return `Sent ${comments(drafts)}.`;
  }
};

/**
 * Goes to a thread's place: the tab its target lives in, with `?thread=` (the comment layer scrolls to the pin
 * and opens it). An outdated thread goes to the version it was made on.
 */
export const showThread = (
  router: Router,
  bundleId: string,
  thread: Thread,
  inVersionMade = false,
): void => {
  const target = inVersionMade ? thread.anchor.target : placedTarget(thread);
  const kind = parsedOf(target)?.kind ?? 'walk';
  const tab = homeTabOf(kind);
  const queryParams = {
    tab: tab === 'walkthrough' ? null : tab,
    thread: thread.id,
    ref: null,
    at: null,
  };
  if (inVersionMade)
    void router.navigate(['/c', bundleId, 'v', thread.anchor.version], {
      queryParams,
    });
  else void router.navigate([], { queryParams, queryParamsHandling: 'merge' });
};

/**
 * "Review and send" (add-web D9) for the change page and its parts: opens the review dialog over the drafts of the
 * version shown and sends what it answers as one review. Call in an injection context below the change page; the
 * returned function opens the dialog (with `verdict` picked) and resolves when it is done.
 */
export const injectReviewFlow = (): ((
  verdict?: ReviewVerdict,
) => Promise<void>) => {
  const dialog = inject(Dialog);
  const threads = inject(ThreadsStore);
  const change = inject(ChangeStore);
  const version = inject(VersionStore);
  const toasts = inject(Toasts);
  const router = inject(Router);
  let busy = false;
  return async (verdict) => {
    const bundle = version.bundle();
    if (busy || bundle === null) return;
    const shown = bundle.version;
    const phase = phaseOf(bundle);
    busy = true;
    try {
      const index = version.index();
      const drafts = threads.drafts();
      const ref = openDialog<ReviewResult, ReviewData, ReviewDialogComponent>(
        dialog,
        ReviewDialogComponent,
        {
          version: shown,
          phase,
          verdict:
            verdict ?? (drafts.length > 0 ? 'request-changes' : 'approve'),
          drafts: drafts.map((t) => ({
            id: t.id,
            where: targetLabel(placedTarget(t), index),
            body: t.body,
            ...(t.choice === undefined ? {} : { choice: t.choice.label }),
          })),
          openDecisions: openDecisions(index, threads.threads()).length,
        },
      );
      const result = await firstValueFrom(ref.closed);
      if (result?.kind === 'jump') {
        const thread = drafts.find((t) => t.id === result.thread);
        if (thread !== undefined) showThread(router, change.id() ?? '', thread);
        return;
      }
      if (result?.kind !== 'send') return;
      const answer = await threads.sendReview(result.verdict, result.body);
      if (!answer.ok) {
        toasts.show(answer.error.message);
        return;
      }
      toasts.show(sentText(result.verdict, drafts.length, shown, phase));
      void change.refresh();
    } finally {
      busy = false;
    }
  };
};
