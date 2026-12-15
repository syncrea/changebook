import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import type { Phase } from '@changebook/format';
import type { ReviewVerdict } from '@changebook/format/contract';

import { ButtonDirective } from '../button.directive';
import { DialogFrameComponent } from '../dialog-frame.component';
import { IconComponent } from '../icon.component';
import { KeyDirective } from '../key.directive';

/** A draft as the dialog lists it. */
export interface ReviewDraft {
  readonly id: string;
  readonly where: string;
  readonly body: string;
  /** A decision's pick (add-list-items-and-quick-decisions D8): "Item 3 · Open Questions → Without authentication". */
  readonly choice?: string;
}

/** What the review dialog shows. */
export interface ReviewData {
  readonly version: number;
  /** The phase of the version reviewed: a plan's verdicts read as a plan's (add-plan-phase D2); a build by default. */
  readonly phase?: Phase;
  readonly drafts: readonly ReviewDraft[];
  /** The verdict picked when it opens (Approve from the header). */
  readonly verdict: ReviewVerdict;
  /** Decisions of the version nobody picked yet (D11): said, never blocking. */
  readonly openDecisions?: number;
}

/** "1 decision is still open", "2 decisions are still open". */
export const openDecisionsLine = (n: number): string =>
  n === 1 ? '1 decision is still open' : `${n} decisions are still open`;

/** How the review dialog closes: send, jump to a draft's place, or nothing (undefined). */
export type ReviewResult =
  | {
      readonly kind: 'send';
      readonly verdict: ReviewVerdict;
      readonly body: string;
    }
  | { readonly kind: 'jump'; readonly thread: string };

/** A verdict as the dialog offers it. */
export interface VerdictChoice {
  readonly verdict: ReviewVerdict;
  readonly label: string;
  readonly hint: string;
}

const BUILD_VERDICTS: readonly VerdictChoice[] = [
  {
    verdict: 'request-changes',
    label: 'Request changes',
    hint: 'The agent works through your comments and publishes the next version.',
  },
  {
    verdict: 'approve',
    label: 'Approve',
    hint: 'This version is good to merge; comments go along as notes.',
  },
  {
    verdict: 'comment',
    label: 'Comment only',
    hint: 'Send the comments without a verdict.',
  },
];

const PLAN_VERDICTS: readonly VerdictChoice[] = [
  {
    verdict: 'request-changes',
    label: 'Request changes',
    hint: 'The agent revises the plan and publishes the next version.',
  },
  {
    verdict: 'approve',
    label: 'Approve plan',
    hint: 'The agent may build it; comments go along as notes.',
  },
  {
    verdict: 'comment',
    label: 'Comment only',
    hint: 'Send the comments without a verdict.',
  },
];

/** The verdicts on a version of `phase` (add-plan-phase D2): a plan is approved to be built, a build to be merged. */
export const verdictsOf = (phase: Phase = 'build'): readonly VerdictChoice[] =>
  phase === 'plan' ? PLAN_VERDICTS : BUILD_VERDICTS;

/** Whether a review can be sent: approving always works; the other verdicts need a draft or a text. */
export const canSend = (
  verdict: ReviewVerdict,
  drafts: number,
  body: string,
): boolean => verdict === 'approve' || drafts > 0 || body.trim() !== '';

/**
 * "Review and send" (add-web D9): the drafts (each jumps to its place), an overall text, the verdict and Send
 * (Ctrl/Cmd+Enter). Approve also works without drafts; the header's Approve opens it with Approve picked. On a plan
 * version the verdicts read as a plan's ("Approve plan": the agent may build it; add-plan-phase D2).
 */
@Component({
  selector: 'app-review-dialog',
  imports: [
    ButtonDirective,
    DialogFrameComponent,
    FormField,
    FormRoot,
    IconComponent,
    KeyDirective,
  ],
  template: `
    <app-dialog-frame [title]="title()" [width]="520">
      <form [formRoot]="reviewForm" (keydown)="key($event)">
        @if (data.drafts.length > 0) {
          <ol
            class="m-0 mb-4 flex max-h-56 list-none flex-col gap-1 overflow-auto p-0"
            aria-label="Your draft comments"
          >
            @for (draft of data.drafts; track draft.id; let i = $index) {
              <li>
                <button
                  type="button"
                  class="grid w-full grid-cols-[22px_1fr] items-start gap-2.5 rounded-control border-0 bg-transparent px-2 py-1.5 text-left hover:bg-wash focus-visible:bg-wash"
                  (click)="ref.close({ kind: 'jump', thread: draft.id })"
                >
                  <span
                    class="grid size-5.5 place-items-center rounded-pin border-[1.5px] border-dashed border-pencil text-tag font-semibold text-pencil-text"
                    aria-hidden="true"
                    >{{ i + 1 }}</span
                  >
                  <span class="min-w-0">
                    <span
                      class="block truncate text-label font-strong text-pencil-text"
                      >{{ draft.where
                      }}{{ draft.choice ? ' → ' + draft.choice : '' }}</span
                    >
                    @if (draft.body !== '') {
                      <span
                        class="line-clamp-2 block text-note text-charcoal"
                        >{{ draft.body }}</span
                      >
                    }
                  </span>
                </button>
              </li>
            }
          </ol>
        } @else {
          <p class="m-0 mb-4 text-note text-mist">
            No draft comments. You can still approve
            {{ data.phase === 'plan' ? 'the plan' : 'v' + data.version }} or
            write an overall note.
          </p>
        }
        <label
          for="review-body"
          class="mb-1.5 block text-label font-medium text-graphite"
          >Overall</label
        >
        <textarea
          id="review-body"
          class="block min-h-21 w-full resize-y py-2 text-ui rounded-control border border-edge bg-paper px-2.5 text-ink hover:border-crease focus-visible:border-ink focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-ink"
          placeholder="Anything that is not about one place. Markdown works."
          [formField]="reviewForm.body"
        ></textarea>
        @if (data.openDecisions; as open) {
          <p
            class="m-0 mt-4 flex items-center gap-1.5 text-note text-mist"
            role="note"
          >
            <app-icon name="info" class="size-3.5" />{{
              openDecisionsLine(open)
            }}
          </p>
        }
        <fieldset class="m-0 mt-4 border-0 p-0">
          <legend class="mb-1.5 p-0 text-label font-medium text-graphite">
            Verdict
          </legend>
          <div class="flex flex-col gap-1">
            @for (v of verdicts; track v.verdict) {
              <label
                class="flex cursor-pointer items-start gap-2.5 rounded-control border px-3 py-2"
                [class]="
                  v.verdict === model().verdict
                    ? 'border-ink bg-wash'
                    : 'border-hairline hover:border-crease'
                "
              >
                <input
                  type="radio"
                  name="verdict"
                  class="mt-1 accent-ink"
                  [value]="v.verdict"
                  [checked]="v.verdict === model().verdict"
                  (change)="pick(v.verdict)"
                />
                <span>
                  <span class="block text-ui font-medium text-ink">{{
                    v.label
                  }}</span>
                  <span class="block text-label text-mist">{{ v.hint }}</span>
                </span>
              </label>
            }
          </div>
        </fieldset>
        <div class="mt-6 flex flex-wrap items-center justify-end gap-2">
          <span class="mr-auto text-caption text-mist max-phone:hidden"
            ><kbd appKey>Ctrl</kbd> + <kbd appKey>Enter</kbd> sends</span
          >
          <button type="button" appButton (click)="ref.close()">Cancel</button>
          <button
            type="submit"
            appButton
            [variant]="model().verdict === 'approve' ? 'primary' : 'pencil'"
            [disabled]="!sendable()"
            aria-keyshortcuts="Control+Enter"
          >
            <app-icon
              [name]="model().verdict === 'approve' ? 'check' : 'send'"
            />{{ sendLabel() }}
          </button>
        </div>
      </form>
    </app-dialog-frame>
  `,
})
export class ReviewDialogComponent {
  readonly ref = inject<DialogRef<ReviewResult>>(DialogRef);
  readonly data = inject<ReviewData>(DIALOG_DATA);
  readonly verdicts = verdictsOf(this.data.phase);
  readonly openDecisionsLine = openDecisionsLine;

  readonly model = signal<{ body: string; verdict: ReviewVerdict }>({
    body: '',
    verdict: this.data.verdict,
  });
  readonly reviewForm = form(this.model, () => undefined, {
    submission: {
      action: async () => {
        this.send();
        return undefined;
      },
    },
  });

  readonly sendable = computed(() =>
    canSend(this.model().verdict, this.data.drafts.length, this.model().body),
  );
  readonly title = computed(() =>
    this.data.drafts.length === 0
      ? `Review v${this.data.version}`
      : `Send ${this.data.drafts.length === 1 ? 'one comment' : `${this.data.drafts.length} comments`} on v${this.data.version}`,
  );
  readonly sendLabel = computed(() =>
    this.model().verdict === 'approve'
      ? this.data.phase === 'plan'
        ? `Approve plan v${this.data.version}`
        : `Approve v${this.data.version}`
      : this.model().verdict === 'request-changes'
        ? 'Request changes'
        : 'Send',
  );

  pick(verdict: ReviewVerdict): void {
    this.model.update((m) => ({ ...m, verdict }));
  }

  send(): void {
    if (!this.sendable()) return;
    this.ref.close({
      kind: 'send',
      verdict: this.model().verdict,
      body: this.model().body.trim(),
    });
  }

  key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.send();
    }
  }
}
