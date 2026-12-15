import { Component, computed, inject } from '@angular/core';
import type { ReviewVerdict } from '@changebook/format/contract';

import { ChangeStore } from '../../data/change.store';
import { ReferenceService } from '../../data/reference.service';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { ButtonDirective } from '../../shared/button.directive';
import { injectReviewFlow } from '../../shared/comments/review-flow';
import { injectThreadActions } from '../../shared/comments/thread-actions';
import { ThreadCardComponent } from '../../shared/comments/thread-card.component';
import { IconComponent } from '../../shared/icon.component';
import { KeyDirective } from '../../shared/key.directive';
import { shortTime } from '../../shared/time';
import { decisionRows, feedbackGroups } from './feedback-groups';

const VERDICTS: Readonly<
  Record<ReviewVerdict, { readonly text: string; readonly tone: string }>
> = {
  'request-changes': {
    text: 'Changes requested',
    tone: 'bg-changes-tint text-changes-text',
  },
  approve: { text: 'Approved', tone: 'bg-approved-tint text-approved-text' },
  comment: { text: 'Comments', tone: 'bg-draft-tint text-draft-text' },
};

/**
 * The Feedback tab (add-web D9): first the open decisions of the version shown (add-list-items-and-quick-decisions
 * D11), then every thread of the version shown, grouped by its place, with its placement
 * (moved, changed, and the Outdated group last), "Show resolved", "Review and send" while drafts exist, and the
 * review rounds so far. A routed container.
 */
@Component({
  selector: 'app-feedback-tab',
  imports: [ButtonDirective, IconComponent, KeyDirective, ThreadCardComponent],
  host: { class: 'block' },
  template: `
    <section
      class="sheet min-h-120 px-sheet pt-8 pb-12 max-phone:rounded-none max-phone:px-4 max-phone:pt-5 max-phone:shadow-none"
      aria-label="Feedback"
    >
      <div class="flex max-w-[72ch] flex-wrap items-center gap-x-4 gap-y-3">
        <div class="min-w-0 flex-1 max-phone:basis-full">
          <h2 class="m-0 text-headline text-ink">Feedback on v{{ shown() }}</h2>
          <p class="m-0 mt-1 text-note text-mist">{{ summary() }}</p>
        </div>
        <label
          class="inline-flex cursor-pointer items-center gap-2 text-note text-graphite select-none"
        >
          <input
            type="checkbox"
            class="size-3.5 accent-ink"
            [checked]="threads.showResolved()"
            (change)="threads.setShowResolved(!threads.showResolved())"
          />Show resolved
        </label>
        @if (threads.drafts().length > 0) {
          <button type="button" appButton variant="pencil" (click)="review()">
            <app-icon name="send" />Review and send
          </button>
        }
      </div>

      @if (decisions().length > 0) {
        <section class="mt-8 max-w-[72ch]" aria-label="Open decisions">
          <h3
            class="m-0 mb-3 flex items-center gap-2 border-b border-seam pb-2 text-caption font-strong text-mist"
          >
            <span class="text-ink">Open decisions</span>
            <span class="tabular-nums">{{ decisions().length }}</span>
          </h3>
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            @for (d of decisions(); track d.ref) {
              <li>
                <button
                  type="button"
                  class="block w-full cursor-pointer rounded-control border-0 bg-transparent px-2 py-1.5 text-left hover:bg-wash focus-visible:bg-wash"
                  (click)="refs.openInTab(d.ref)"
                >
                  <span class="block text-label font-strong text-graphite">{{
                    d.where
                  }}</span>
                  <span class="block text-ui text-ink">{{ d.question }}</span>
                  <span class="mt-0.5 block text-label text-mist">
                    @for (o of d.options; track o.id; let last = $last) {
                      {{ o.label }}{{ o.recommended ? ' (recommended)' : ''
                      }}{{ last ? '' : ' · ' }}
                    }
                  </span>
                </button>
              </li>
            }
          </ul>
        </section>
      }

      @for (group of groups(); track group.key) {
        <section class="mt-8 max-w-[72ch]" [attr.aria-label]="group.title">
          <h3
            class="m-0 mb-3 flex items-center gap-2 border-b border-seam pb-2 text-caption font-strong text-mist"
          >
            @if (group.key === 'outdated') {
              <app-icon name="alert" class="size-3.5" />
            }
            <span
              [class]="
                group.mono ? 'font-mono text-address text-ink' : 'text-ink'
              "
              >{{ group.title }}</span
            >
            <span class="tabular-nums">{{ group.items.length }}</span>
          </h3>
          @if (group.key === 'outdated') {
            <p class="m-0 mb-3 text-note text-mist">
              Their place is not in v{{ shown() }} any more; each opens in the
              version it was made on.
            </p>
          }
          <div class="flex flex-col gap-3">
            @for (item of group.items; track item.thread.id) {
              <app-thread-card
                look="list"
                [thread]="item.thread"
                [bundleId]="change.id() ?? ''"
                [where]="item.where"
                (act)="act({ thread: item.thread, action: $event })"
              />
            }
          </div>
        </section>
      } @empty {
        @if (!threads.loading() && decisions().length === 0) {
          <div class="mt-10 max-w-[60ch] text-ui text-graphite">
            <p class="m-0">{{ emptyText() }}</p>
            <p class="m-0 mt-2 text-note text-mist">
              Press <kbd appKey>c</kbd> and click a part of the walkthrough, the
              code or the spec, or select a few words to quote them.
            </p>
          </div>
        }
      }

      @if (reviews().length > 0) {
        <section class="mt-10 max-w-[72ch]" aria-label="Reviews">
          <h3
            class="m-0 mb-3 border-b border-seam pb-2 text-caption font-strong text-ink"
          >
            Reviews
          </h3>
          <ol class="m-0 flex list-none flex-col gap-2.5 p-0">
            @for (r of reviews(); track r.round) {
              <li class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span
                  class="rounded-pill px-2 py-px text-tag font-semibold"
                  [class]="r.tone"
                  >{{ r.verdict }}</span
                >
                <span class="text-note text-graphite"
                  >Round {{ r.round }} on v{{ r.version }} · {{ r.threads }} ·
                  {{ r.when }}</span
                >
                @if (r.body) {
                  <p
                    class="m-0 w-full pl-1 text-note whitespace-pre-wrap text-charcoal"
                  >
                    {{ r.body }}
                  </p>
                }
              </li>
            }
          </ol>
        </section>
      }
    </section>
  `,
})
export class FeedbackTabComponent {
  readonly threads = inject(ThreadsStore);
  readonly change = inject(ChangeStore);
  readonly version = inject(VersionStore);
  readonly review = injectReviewFlow();
  readonly act = injectThreadActions();
  readonly refs = inject(ReferenceService);

  readonly shown = computed(() => this.version.bundle()?.version ?? 1);
  readonly groups = computed(() =>
    feedbackGroups(
      this.threads.threads(),
      this.version.index(),
      this.threads.showResolved(),
    ),
  );
  /** The decisions nobody picked yet: the first group (D11), each row jumps to its control. */
  readonly decisions = computed(() =>
    decisionRows(this.version.index(), this.threads.threads()),
  );
  readonly summary = computed(() => {
    const all = this.threads.threads();
    const open = all.filter((t) => t.state === 'open' && !t.draft).length;
    const drafts = all.filter((t) => t.draft).length;
    const resolved = all.filter((t) => t.state === 'resolved').length;
    return [
      `${open} open`,
      ...(drafts > 0 ? [`${drafts} draft${drafts === 1 ? '' : 's'}`] : []),
      `${resolved} resolved`,
    ].join(' · ');
  });
  readonly emptyText = computed(() =>
    this.threads.threads().length === 0
      ? 'No comments yet.'
      : 'No open threads. Resolved ones show with "Show resolved".',
  );
  readonly reviews = computed(() =>
    [...this.change.reviews()].reverse().map((r) => ({
      round: r.round,
      version: r.version,
      verdict: VERDICTS[r.verdict].text,
      tone: VERDICTS[r.verdict].tone,
      body: r.body ?? '',
      threads:
        r.threads.length === 1 ? '1 comment' : `${r.threads.length} comments`,
      when: shortTime(r.createdAt),
    })),
  );
}
