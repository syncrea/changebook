import { Component, input } from '@angular/core';

/**
 * The frame of a dialog: a paper card with a title, its content and a row of actions at the end
 * (`<div dialogActions>`). Sized by `width` (px, 440 by default).
 *
 * ```html
 * <app-dialog-frame title="Delete this change?">
 *   <p>…</p>
 *   <div dialogActions><button appButton>Cancel</button></div>
 * </app-dialog-frame>
 * ```
 */
@Component({
  selector: 'app-dialog-frame',
  host: {
    class:
      'block max-h-[calc(100dvh-var(--keyboard,0px)-24px)] max-w-full overflow-y-auto rounded-sheet bg-paper p-6 text-ui text-charcoal shadow-pop motion-safe:animate-pop max-phone:p-5',
    '[style.width.px]': 'width()',
    role: 'document',
  },
  template: `
    <h2 class="m-0 mb-3 text-headline text-ink">{{ title() }}</h2>
    <ng-content />
    <div class="mt-6 flex flex-wrap justify-end gap-2 empty:hidden">
      <ng-content select="[dialogActions]" />
    </div>
  `,
})
export class DialogFrameComponent {
  readonly title = input.required<string>();
  readonly width = input(440);
}
