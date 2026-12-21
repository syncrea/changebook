import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import type { Option, TextQuote } from '@changebook/format';

import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import { MenuDirective, MenuItemDirective } from '../menu.directive';

/** How a composer was left without adding: `dirty` when text was typed (the layer asks first). */
export interface ComposerCancel {
  readonly dirty: boolean;
}

/**
 * The composer (add-web D9): a 380 px paper card anchored to what is commented (`docked`: in the context pane, the
 * pane's width). It names the target, shows the
 * quote, takes Markdown with focus, adds a draft with Ctrl/Cmd+Enter, cancels with Esc, and offers "Send now" in
 * a small menu. Pure: the comment layer places it and saves.
 */
@Component({
  selector: 'app-composer',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    FormField,
    FormRoot,
    IconComponent,
    MenuDirective,
    MenuItemDirective,
  ],
  host: {
    '[class]': 'docked() ? dockedClass : floatingClass',
    role: 'dialog',
    '[attr.aria-label]': '"Comment on " + label()',
    'data-cb-ui': '',
  },
  template: `
    <form [formRoot]="commentForm">
      <div class="flex items-center gap-2 px-3 pt-2.5 text-label text-mist">
        <app-icon name="comment" class="size-3.5 text-pencil" />On
        <b class="min-w-0 truncate font-semibold text-pencil-text">{{
          label()
        }}</b>
      </div>
      @if (decision(); as d) {
        <div
          class="mx-3 mt-2 flex flex-wrap items-center gap-1"
          aria-label="Your pick"
        >
          @for (o of d.options; track o.id) {
            <span
              class="inline-flex items-center gap-1 rounded-small px-1.75 py-px text-label"
              [class]="
                o.id === d.chosen
                  ? 'border-[1.5px] border-dashed border-pencil bg-pencil-tint font-medium text-pencil-text'
                  : 'border border-hairline text-mist'
              "
              >{{ o.label }}</span
            >
          }
        </div>
      }
      @if (quote(); as q) {
        <blockquote
          class="mx-3 mt-2 mb-0 line-clamp-3 rounded-small border border-pencil-edge bg-pencil-tint px-2.5 py-1 text-note text-charcoal"
        >
          {{ q.exact }}
        </blockquote>
      }
      <textarea
        #text
        class="mx-3 my-2.5 block min-h-19 w-[calc(100%-24px)] resize-y rounded-control border border-edge bg-paper px-2.5 py-2 text-ui text-ink focus-visible:border-transparent focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-pencil"
        [placeholder]="
          decision() === null
            ? 'What is off here? Markdown works.'
            : 'Why this one? Markdown works.'
        "
        [attr.aria-label]="decision() === null ? 'Comment' : 'Note'"
        [formField]="commentForm.body"
        (keydown)="key($event)"
      ></textarea>
      @if (error(); as message) {
        <p class="mx-3 mt-0 mb-2 text-label text-del-text" role="alert">
          {{ message }}
        </p>
      }
      <div class="flex items-center gap-2 px-3 pb-3">
        <span
          class="mr-auto font-mono text-caption whitespace-nowrap text-mist max-phone:hidden"
          >Ctrl + Enter</span
        >
        <button
          type="button"
          appButton
          size="compact"
          class="max-phone:mr-auto"
          (click)="leave()"
        >
          Cancel
        </button>
        <span class="inline-flex">
          <button
            type="submit"
            appButton
            variant="pencil"
            size="compact"
            aria-keyshortcuts="Control+Enter"
            [class.rounded-r-none]="decision() === null"
            [disabled]="empty() || busy()"
          >
            {{ decision() === null ? 'Add to feedback' : 'Save the note' }}
          </button>
          @if (decision() === null) {
            <button
              type="button"
              appButton
              variant="pencil"
              size="icon-sm"
              class="rounded-l-none border-l-paper/30"
              aria-label="More ways to send"
              [disabled]="empty() || busy()"
              [cdkMenuTriggerFor]="more"
              [cdkMenuPosition]="[
                {
                  originX: 'end',
                  originY: 'bottom',
                  overlayX: 'end',
                  overlayY: 'top',
                  offsetY: 6,
                },
              ]"
            >
              <app-icon name="down" class="size-3.5" />
            </button>
          }
        </span>
        <ng-template #more>
          <div cdkMenu appMenu [menuWidth]="240" data-cb-ui>
            <button
              type="button"
              cdkMenuItem
              appMenuItem
              (cdkMenuItemTriggered)="send(false)"
            >
              <app-icon name="send" />
              <span
                >Send now<span class="block text-label text-mist"
                  >Without waiting for the review</span
                ></span
              >
            </button>
          </div>
        </ng-template>
      </div>
    </form>
  `,
})
export class ComposerComponent {
  /** What is commented ("¶ 1 · Intro", "Lines 12–14 · guard.ts"). */
  readonly label = input.required<string>();
  readonly quote = input<TextQuote | undefined>(undefined);
  /** Saving: the buttons wait. */
  readonly busy = input(false);
  /** Why the last save failed, or null. */
  readonly error = input<string | null>(null);
  /** Docked in a container (the context pane): full width and a border, no float shadow (DESIGN.md "Elevation"). */
  readonly docked = input(false);
  /** The text it starts with (a draft pick's note). */
  readonly initial = input('');
  /** On a draft pick (D8): the decision's options and the pick; the text is the pick's note. */
  readonly decision = input<{
    readonly options: readonly Option[];
    readonly chosen: string;
  } | null>(null);

  readonly floatingClass =
    'block w-95 max-w-[calc(100vw-24px)] rounded-card border border-hairline bg-paper shadow-pop motion-safe:animate-pop max-phone:w-full max-phone:max-w-none';
  readonly dockedClass =
    'block w-full rounded-card border border-hairline bg-paper motion-safe:animate-rise';

  /** Add the text: `draft` true for the feedback, false for "Send now". */
  readonly add = output<{ readonly body: string; readonly draft: boolean }>();
  readonly dismiss = output<ComposerCancel>();

  private readonly text =
    viewChild.required<ElementRef<HTMLTextAreaElement>>('text');

  readonly model = signal({ body: '' });
  readonly commentForm = form(this.model, () => undefined, {
    submission: {
      action: async () => {
        this.send(true);
        return undefined;
      },
    },
  });
  readonly empty = computed(() => this.model().body.trim() === '');
  /** Text was typed that would be lost (beyond the note it started with). */
  readonly dirty = computed(
    () => this.model().body.trim() !== this.initial().trim(),
  );

  constructor() {
    let started = false;
    effect(() => {
      const initial = this.initial();
      if (started) return;
      started = true;
      if (initial !== '') untracked(() => this.model.set({ body: initial }));
    });
    afterNextRender(() => {
      this.focus();
    });
  }

  /** Puts the focus into the text field. */
  focus(): void {
    this.text().nativeElement.focus({ preventScroll: true });
  }

  send(draft: boolean): void {
    if (this.empty() || this.busy()) return;
    this.add.emit({ body: this.model().body.trim(), draft });
  }

  leave(): void {
    this.dismiss.emit({ dirty: this.dirty() });
  }

  key(event: KeyboardEvent): void {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.send(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.leave();
    }
  }
}
