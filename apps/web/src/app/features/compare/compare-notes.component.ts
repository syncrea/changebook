import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AvatarComponent } from '../../shared/avatar.component';
import type { NoteView } from './compare-view';
import { TextPiecesComponent } from './text-pieces.component';

/**
 * Notes (D10 §1): each version's note after the first one compared, and the threads it answered: the owner's
 * remark where it was made, and the agent's answer.
 */
@Component({
  selector: 'app-compare-notes',
  imports: [AvatarComponent, RouterLink, TextPiecesComponent],
  host: { class: 'flex flex-col divide-y divide-seam' },
  template: `
    @for (note of notes(); track note.version) {
      <article class="py-5 first:pt-0 last:pb-0">
        <header class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <h3 class="m-0 font-mono text-address font-semibold text-ink">
            v{{ note.version }}
          </h3>
          <span class="text-label font-normal text-mist"
            >{{ note.publisher }} · {{ note.when }}</span
          >
        </header>
        @if (note.note; as text) {
          <p class="mt-1.5 mb-0 max-w-[64ch] text-ui text-charcoal">
            <app-text-pieces [pieces]="text" />
          </p>
        } @else {
          <p class="mt-1.5 mb-0 text-ui text-mist">No note.</p>
        }
        @if (note.answered.length > 0) {
          <ul
            class="m-0 mt-4 flex list-none flex-col gap-3 p-0"
            [attr.aria-label]="'Threads v' + note.version + ' answered'"
          >
            @for (thread of note.answered; track thread.id) {
              <li
                class="overflow-hidden rounded-card border border-hairline bg-paper"
              >
                <div class="flex gap-2.5 px-3.5 pt-3 pb-3">
                  <app-avatar
                    [name]="thread.author || 'Owner'"
                    kind="person"
                    [size]="22"
                  />
                  <div class="min-w-0 flex-1 text-note text-charcoal">
                    <div
                      class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
                    >
                      <span class="font-medium text-ink">{{
                        thread.author || 'A remark'
                      }}</span>
                      @if (thread.where !== null && thread.link !== null) {
                        <a
                          class="min-w-0 truncate font-mono text-caption text-mist no-underline hover:text-ink hover:underline"
                          [routerLink]="thread.link.commands"
                          [queryParams]="thread.link.queryParams"
                          [title]="'The thread where it was asked'"
                          >{{ thread.where }}</a
                        >
                      }
                      <span class="flex-1"></span>
                      <span
                        class="rounded-pill bg-pencil-tint px-2 py-px text-tag font-strong text-pencil-text"
                        >{{ thread.open ? 'Still open' : 'Resolved' }}</span
                      >
                    </div>
                    @if (thread.remark; as remark) {
                      <p class="mt-1 mb-0">
                        <app-text-pieces [pieces]="remark" />
                      </p>
                    } @else {
                      <p class="mt-1 mb-0 text-mist">
                        This thread is no longer on the server.
                      </p>
                    }
                  </div>
                </div>
                <div
                  class="flex gap-2.5 border-t border-seam bg-wash px-3.5 py-3"
                >
                  <app-avatar
                    [name]="note.publisher"
                    kind="agent"
                    [size]="22"
                  />
                  <div class="min-w-0 flex-1 text-note text-charcoal">
                    <span class="font-medium text-ink">{{
                      note.publisher
                    }}</span>
                    <span class="text-mist">
                      answered in v{{ note.version }}</span
                    >
                    <p class="mt-1 mb-0">
                      <app-text-pieces [pieces]="thread.reply" />
                    </p>
                  </div>
                </div>
              </li>
            }
          </ul>
        }
      </article>
    }
  `,
})
export class CompareNotesComponent {
  readonly notes = input.required<readonly NoteView[]>();
}
