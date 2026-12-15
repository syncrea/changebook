import { Component, input, output } from '@angular/core';
import type { Thread } from '@changebook/format/contract';

import {
  ThreadCardComponent,
  type ThreadAction,
} from './thread-card.component';

/** An action on one thread of a stack. */
export interface StackAction {
  readonly thread: Thread;
  readonly action: ThreadAction;
}

/**
 * The threads of one place, one card under the other: the popover a pin opens, and the threads docked under a
 * diff line (add-web D9). Pure.
 */
@Component({
  selector: 'app-thread-stack',
  imports: [ThreadCardComponent],
  host: {
    class: 'flex flex-col gap-2',
    'data-cb-ui': '',
    '[class.w-100]': 'look() === "popover"',
    '[class.max-w-[calc(100vw-24px)]]': 'look() === "popover"',
    '[attr.role]': 'look() === "popover" ? "dialog" : null',
    '[attr.aria-label]':
      'look() === "popover" ? "Threads on " + where() : null',
  },
  template: `
    @for (thread of threads(); track thread.id) {
      <app-thread-card
        [thread]="thread"
        [bundleId]="bundleId()"
        [where]="where()"
        [look]="look()"
        (act)="act.emit({ thread, action: $event })"
      />
    }
  `,
})
export class ThreadStackComponent {
  readonly threads = input.required<readonly Thread[]>();
  readonly bundleId = input.required<string>();
  readonly where = input('');
  readonly look = input<'popover' | 'docked'>('popover');

  readonly act = output<StackAction>();
}
