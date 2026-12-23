import { Component, computed, input, output } from '@angular/core';

import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import { openDecisionsText } from '../../data/threads.store';
import { KeyDirective } from '../key.directive';

/**
 * The bottom of the change view (add-web D9): in comment mode the pencil banner ("Comment mode: click a part or
 * select text · Esc to leave", the draft count, "Review and send", "Done"); outside it, while drafts exist, the
 * ink feedback bar ("N comments in your feedback · Review and send"). Both add the open decisions of the version
 * shown ("· 2 open decisions"), quietly. Pure.
 */
@Component({
  selector: 'app-feedback-bar',
  imports: [ButtonDirective, IconComponent, KeyDirective],
  host: { 'data-cb-ui': '', class: 'contents' },
  template: `
    @if (commenting()) {
      <div
        class="fixed bottom-5 left-1/2 z-45 inline-flex -translate-x-1/2 items-center gap-3 rounded-pill bg-pencil py-1.75 pr-2 pl-3.5 text-note whitespace-nowrap text-paper shadow-pop motion-safe:animate-rise max-phone:right-[calc(--spacing(3)+env(safe-area-inset-right,0px))] max-phone:bottom-[calc(--spacing(3)+env(safe-area-inset-bottom,0px))] max-phone:left-[calc(--spacing(3)+env(safe-area-inset-left,0px))] max-phone:translate-x-0 max-phone:justify-between max-phone:gap-2 max-phone:@container/bar"
        role="status"
      >
        <app-icon name="comment" class="size-3.75 @max-bar-count/bar:hidden" />
        <span
          ><b class="font-semibold">Comment mode</b
          ><span class="max-phone:hidden">
            · {{ hint() }} · <kbd appKey tone="on-fill">Esc</kbd> to leave</span
          ></span
        >
        <span class="sr-only">{{ bannerText() }}</span>
        <span class="opacity-85" aria-hidden="true"
          >{{ draftsText() }}
          @if (openDecisions() > 0) {
            <span class="@max-bar-words/bar:hidden"
              >· {{ openDecisions() }} open<span
                class="@max-bar-decisions/bar:hidden"
              >
                {{ decisionsWord() }}</span
              ></span
            >
          }
        </span>
        @if (drafts() > 0) {
          <button
            type="button"
            class="inline-flex h-6.5 items-center gap-1.5 rounded-pill border-0 bg-paper/16 px-3 text-label font-semibold text-paper hover:bg-paper/24 max-phone:px-2.25"
            (click)="review.emit()"
            aria-label="Review and send"
          >
            <app-icon name="send" class="size-3.25" /><span
              class="max-phone:hidden"
              >Review and send</span
            >
          </button>
        }
        <button
          type="button"
          class="h-6.5 rounded-pill border-0 bg-paper px-3 text-label font-semibold text-pencil-text hover:bg-pencil-tint"
          (click)="done.emit()"
        >
          Done
        </button>
      </div>
    } @else if (drafts() > 0) {
      <!-- On phones the bar is a container: narrower bars drop words (styles.css, --container-bar-*), never the
           count or the button; the full sentence stays for screen readers. -->
      <div
        class="fixed bottom-5 left-1/2 z-45 inline-flex -translate-x-1/2 items-center gap-3.5 rounded-card bg-ink py-2 pr-2 pl-4 text-button whitespace-nowrap text-paper shadow-pop motion-safe:animate-rise max-phone:right-[calc(--spacing(3)+env(safe-area-inset-right,0px))] max-phone:bottom-[calc(--spacing(3)+env(safe-area-inset-bottom,0px))] max-phone:left-[calc(--spacing(3)+env(safe-area-inset-left,0px))] max-phone:translate-x-0 max-phone:justify-between max-phone:@container/bar"
        role="status"
      >
        <span class="sr-only">{{ feedbackText() }}</span>
        <span
          class="inline-flex min-w-0 items-center gap-2.5"
          aria-hidden="true"
          ><span
            class="inline-grid h-5.5 min-w-5.5 place-items-center rounded-pill border-[1.5px] border-dashed border-pencil-ring px-1 text-caption font-semibold tabular-nums"
            >{{ drafts() }}</span
          ><span>
            @if (openDecisions() > 0) {
              <span class="max-phone:hidden">{{ commentsWord() }} </span
              ><span class="@max-bar-words/bar:hidden">in your feedback </span
              ><span class="text-bar-muted"
                >· {{ openDecisions() }} open<span
                  class="@max-bar-decisions/bar:hidden"
                >
                  {{ decisionsWord() }}</span
                ></span
              >
            } @else {
              <span class="@max-bar-words/bar:hidden"
                >{{ commentsWord() }} </span
              ><span class="@max-bar-count/bar:hidden">in your feedback</span>
            }
          </span></span
        >
        <button
          type="button"
          appButton
          size="compact"
          class="shrink-0 border-paper"
          (click)="review.emit()"
        >
          <app-icon name="send" />Review and send
        </button>
      </div>
    }
  `,
})
export class FeedbackBarComponent {
  readonly commenting = input.required<boolean>();
  readonly drafts = input.required<number>();
  /** Decisions of the version shown nobody picked yet (add-list-items-and-quick-decisions D11). */
  readonly openDecisions = input(0);

  /** What the banner says to do. */
  readonly hint = input('click a part or select text');

  readonly review = output();
  readonly done = output();

  readonly decisionsText = computed(() =>
    openDecisionsText(this.openDecisions()),
  );

  readonly commentsWord = computed(() =>
    this.drafts() === 1 ? 'comment' : 'comments',
  );

  readonly decisionsWord = computed(() =>
    this.openDecisions() === 1 ? 'decision' : 'decisions',
  );

  /** The ink bar's whole sentence, for screen readers: on phones the visible one drops words. */
  readonly feedbackText = computed(
    () =>
      `${this.drafts()} ${this.commentsWord()} in your feedback` +
      (this.openDecisions() > 0 ? ` · ${this.decisionsText()}` : ''),
  );

  /** The banner's count for screen readers: on phones the visible one drops the decisions' words. */
  readonly bannerText = computed(
    () =>
      this.draftsText() +
      (this.openDecisions() > 0 ? ` · ${this.decisionsText()}` : ''),
  );

  readonly draftsText = computed(() => {
    const n = this.drafts();
    return n === 0 ? 'No drafts' : n === 1 ? '1 draft' : `${n} drafts`;
  });
}
