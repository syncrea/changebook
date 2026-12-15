import { Component, computed, input } from '@angular/core';
import type { Thread } from '@changebook/format/contract';

import { AvatarComponent } from '../avatar.component';
import { relativeTime } from '../time';

/**
 * The read-only card of threads docked under a diff line, used until the comment builder provides its own
 * through `THREAD_DOCK`: author, time, state, the body as plain text, and the latest reply.
 */
@Component({
  selector: 'app-docked-thread',
  imports: [AvatarComponent],
  host: { class: 'flex flex-col gap-2' },
  template: `
    @for (card of cards(); track card.id) {
      <article
        class="rounded-card border border-hairline bg-paper px-3.5 py-3 font-sans shadow-chip"
        [attr.data-thread]="card.id"
      >
        <header class="flex items-center gap-2 text-label">
          <app-avatar [name]="card.author" [kind]="card.kind" [size]="22" />
          <span class="font-strong text-ink">{{ card.author }}</span>
          <span class="text-mist">{{ card.when }}</span>
          <span
            class="ml-auto rounded-pill bg-pencil-tint px-2 py-px text-tag font-strong text-pencil-text"
            >{{ card.state }}</span
          >
        </header>
        <p
          class="m-0 mt-1.5 text-button whitespace-pre-wrap text-charcoal"
          [textContent]="card.body"
        ></p>
        @if (card.reply; as reply) {
          <p class="m-0 mt-2 border-t border-seam pt-2 text-note text-graphite">
            <span class="font-strong">{{ reply.author }}</span>
            {{ reply.body }}
          </p>
        }
      </article>
    }
  `,
})
export class DockedThreadComponent {
  readonly threads = input.required<readonly Thread[]>();
  readonly target = input.required<string>();

  readonly cards = computed(() =>
    this.threads().map((thread) => {
      const last = thread.replies.filter((r) => r.kind === 'reply').at(-1);
      return {
        id: thread.id,
        author: thread.author.name,
        kind: thread.author.kind,
        when: relativeTime(thread.createdAt),
        state: thread.draft ? 'Draft' : 'Open',
        body: thread.body,
        reply:
          last === undefined
            ? null
            : { author: last.author.name, body: last.body },
      };
    }),
  );
}
