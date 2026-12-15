import { inject } from '@angular/core';
import { Router } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { ReferenceService } from '../../data/reference.service';
import { ThreadsStore } from '../../data/threads.store';
import { Toasts } from '../toasts';
import { showThread } from './review-flow';
import type { StackAction } from './thread-stack.component';

/**
 * Runs what the owner does on a thread card (reply, resolve, reopen, edit or delete a draft, go to its place) and
 * says in a toast when the server refused. Call in an injection context below the change page.
 */
export const injectThreadActions = (): ((
  action: StackAction,
) => Promise<void>) => {
  const threads = inject(ThreadsStore);
  const change = inject(ChangeStore);
  const router = inject(Router);
  const toasts = inject(Toasts);
  const refs = inject(ReferenceService);
  return async ({ thread, action }) => {
    const answer = await (async () => {
      switch (action.kind) {
        case 'reply':
          return threads.reply(thread.id, action.body);
        case 'resolve':
          return threads.resolve(thread.id, action.body);
        case 'reopen':
          return threads.reopen(thread.id);
        case 'edit':
          return threads.edit(thread.id, action.body);
        case 'delete':
          return threads.remove(thread.id);
        case 'show':
          showThread(router, change.id() ?? '', thread);
          return undefined;
        case 'ref':
          refs.open(action.request.ref, action.request.event);
          return undefined;
        case 'show-made':
          showThread(router, change.id() ?? '', thread, true);
          return undefined;
      }
    })();
    if (answer !== undefined && !answer.ok) toasts.show(answer.error.message);
  };
};
