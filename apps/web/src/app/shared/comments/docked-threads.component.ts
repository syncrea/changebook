import { Component, inject, input } from '@angular/core';
import type { Thread } from '@changebook/format/contract';

import { ChangeStore } from '../../data/change.store';
import { injectThreadActions } from './thread-actions';
import { ThreadStackComponent } from './thread-stack.component';

/**
 * The threads docked under a diff line, for a diff that renders its docking rows itself: give it the threads that
 * end on the line and the line's target (the code view's `THREAD_DOCK` takes this component). Full thread cards
 * with reply, resolve and reopen; drafts with edit and delete. Must live below the change page (it uses the
 * change's stores).
 */
@Component({
  selector: 'app-docked-threads',
  imports: [ThreadStackComponent],
  template: `
    <app-thread-stack
      look="docked"
      [threads]="threads()"
      [bundleId]="change.id() ?? ''"
      (act)="act($event)"
    />
  `,
})
export class DockedThreadsComponent {
  readonly change = inject(ChangeStore);
  readonly act = injectThreadActions();

  readonly threads = input.required<readonly Thread[]>();
  /** The line (or hunk, or file) the threads dock at. */
  readonly target = input.required<string>();
}
