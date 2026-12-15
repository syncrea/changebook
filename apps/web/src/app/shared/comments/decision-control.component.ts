import { Component, computed, input, output } from '@angular/core';
import type { Option } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { IconComponent } from '../icon.component';

/** Where a decision stands in the version shown (add-list-items-and-quick-decisions D8). */
export type DecisionState = 'open' | 'draft' | 'sent' | 'answered';

/** The state of a decision from the thread that answers it (`decisionOn`), if any. */
export const decisionState = (thread: Thread | undefined): DecisionState =>
  thread === undefined
    ? 'open'
    : thread.draft
      ? 'draft'
      : thread.state === 'open'
        ? 'sent'
        : 'answered';

/** The options and the pick a composer on a draft pick shows (its note is the draft's body), or null. */
export const composerDecision = (
  draft: Thread | undefined,
): { readonly options: readonly Option[]; readonly chosen: string } | null => {
  const options = draft?.anchor.options;
  const chosen = draft?.choice?.option;
  return options === undefined || chosen === undefined
    ? null
    : { options, chosen };
};

const OPTION =
  'inline-flex min-h-7.5 items-center gap-1.5 rounded-control px-2.5 py-1 text-left text-button leading-snug ' +
  'transition-[background-color,border-color,color] duration-(--app-press) ease-app ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

/** Each option's look by the decision's state and whether it is the pick (DESIGN.md "Threads and Pins"). */
const TONES = {
  /** Ink on paper: the open control is no comment yet (The Pencil Is The Reviewer Rule). */
  open: 'cursor-pointer border border-edge bg-paper text-ink hover:border-crease hover:bg-wash',
  /** The owner's draft pick: Pencil Tint with a dashed pencil border. */
  draft:
    'cursor-pointer border-[1.5px] border-dashed border-pencil bg-pencil-tint text-pencil-text',
  /** The owner's sent pick: solid pencil with a check. */
  sent: 'border border-pencil bg-pencil text-paper',
  /** A pick a version answered: paper with an Edge ring and a check, as a resolved pin. */
  answered: 'border border-edge bg-paper text-ink',
  /** The options not picked once the pick is sent. */
  rest: 'border border-hairline bg-paper text-mist',
} as const;

/**
 * The control of a quick decision (add-list-items-and-quick-decisions D8) in place of an option list: the options
 * as quiet buttons in a row (`role="radiogroup"`, each a `role="radio"`), usable in and outside comment mode.
 * Tab reaches the group, the arrows move between options, Space or Enter picks. Open: ink on paper after a Mist
 * "Decide". The author's recommended option (`(*)`) says "recommended" in Mist with a thumbs-up, never in pencil.
 * A draft pick shows in Pencil Tint with a dashed border and "Add a note"; a sent pick is solid pencil with a check
 * and takes no other; an answered one shows its pick and "answered in vN". Pure: picks go out as {@link pick}.
 */
@Component({
  selector: 'app-decision-control',
  imports: [IconComponent],
  host: { class: 'block', 'data-cb-ui': 'decision' },
  template: `
    <div
      class="mt-2 mb-1 flex flex-wrap items-center gap-1.5"
      role="radiogroup"
      [attr.aria-label]="'Decide: ' + question()"
      [attr.aria-readonly]="readonly() ? 'true' : null"
    >
      @if (state() === 'open') {
        <span class="mr-0.5 text-label font-medium text-mist">Decide</span>
      }
      @for (o of options(); track o.id; let i = $index) {
        <button
          type="button"
          role="radio"
          [class]="classOf(o)"
          [attr.aria-checked]="o.id === chosen()"
          [attr.aria-label]="o.label + (o.recommended ? ', recommended' : '')"
          [attr.aria-disabled]="readonly() ? 'true' : null"
          [attr.data-option]="o.id"
          [tabIndex]="i === focusAt() ? 0 : -1"
          (click)="choose(o)"
          (keydown)="key($event)"
        >
          @if (
            o.id === chosen() && (state() === 'sent' || state() === 'answered')
          ) {
            <app-icon name="check" class="size-3.5" [strokeWidth]="2.25" />
          }
          <span>{{ o.label }}</span>
          @if (o.recommended) {
            <span
              class="inline-flex items-center gap-1 text-label font-medium whitespace-nowrap"
              [class]="
                o.id === chosen() && state() === 'sent'
                  ? 'text-paper/80'
                  : 'text-mist'
              "
              ><app-icon name="recommended" class="size-3.5" />recommended</span
            >
          }
        </button>
      }
      @if (state() === 'draft') {
        <button
          type="button"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-2 text-label font-medium text-pencil-text hover:bg-pencil-tint"
          (click)="note.emit()"
        >
          <app-icon name="comment" class="size-3.5" />{{
            hasNote() ? 'Edit the note' : 'Add a note'
          }}
        </button>
      } @else if (state() === 'sent') {
        <span class="text-label text-mist">Sent</span>
      } @else if (state() === 'answered') {
        <span class="text-label font-strong text-approved-text">{{
          answeredText()
        }}</span>
      }
    </div>
  `,
})
export class DecisionControlComponent {
  /** The decision's options, as the version shows them. */
  readonly options = input.required<readonly Option[]>();
  /** The thread that answers the decision in the version shown, if any. */
  readonly thread = input<Thread | undefined>(undefined);
  /** What is asked, for the group's name (the item's text or the place's label). */
  readonly question = input('');
  /** A pick is on its way: further picks wait. */
  readonly busy = input(false);

  /** An option was picked (also the picked one again: that withdraws the draft). */
  readonly pick = output<string>();
  /** "Add a note": the composer on the draft's note. */
  readonly note = output();

  readonly state = computed(() => decisionState(this.thread()));
  readonly chosen = computed(() => this.thread()?.choice?.option);
  /** Once sent the pick is fixed (D7): a change of mind is a reply. */
  readonly readonly = computed(() => this.state() === 'sent');
  readonly hasNote = computed(() => (this.thread()?.body ?? '').trim() !== '');
  readonly answeredText = computed(() => {
    const v = this.thread()?.resolvedIn;
    return v === undefined ? 'answered' : `answered in v${v}`;
  });
  /** The option Tab reaches: the pick, else the first. */
  readonly focusAt = computed(() =>
    Math.max(
      0,
      this.options().findIndex((o) => o.id === this.chosen()),
    ),
  );

  classOf(option: Option): string {
    const state = this.state();
    if (option.id !== this.chosen()) {
      return `${OPTION} ${state === 'sent' ? TONES.rest : TONES.open}`;
    }
    return `${OPTION} ${TONES[state]}`;
  }

  choose(option: Option): void {
    if (this.readonly() || this.busy()) return;
    this.pick.emit(option.id);
  }

  /** The arrows move between the options (Home and End to the ends); picking stays Space or Enter. */
  key(event: KeyboardEvent): void {
    const keys: Readonly<Record<string, number>> = {
      ArrowRight: 1,
      ArrowDown: 1,
      ArrowLeft: -1,
      ArrowUp: -1,
    };
    const group = (event.target as HTMLElement).closest('[role="radiogroup"]');
    const radios = [
      ...(group?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []),
    ];
    const at = radios.indexOf(event.target as HTMLElement);
    if (at === -1 || radios.length === 0) return;
    const by = keys[event.key];
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? radios.length - 1
          : by === undefined
            ? undefined
            : (at + by + radios.length) % radios.length;
    if (next === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    for (const [i, radio] of radios.entries())
      radio.tabIndex = i === next ? 0 : -1;
    radios[next]?.focus();
  }
}
