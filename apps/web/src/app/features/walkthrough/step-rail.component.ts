import {
  afterRenderEffect,
  Component,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { IconComponent } from '../../shared/icon.component';
import { scrollToShow } from '../../shared/walk/walk-view';

/** A step as the rail shows it. */
export interface RailStep {
  readonly slug: string;
  /** 0 is the intro. */
  readonly number: number;
  readonly name: string;
  /** What a screen reader says. */
  readonly label: string;
  /** Unchanged since the version reviewed last. */
  readonly dimmed: boolean;
  readonly threads: 'open' | 'resolved' | null;
}

/**
 * The rail of the walkthrough's steps (DESIGN.md "Layout"): their numbers, the one in view marked, a dot for
 * threads, the name beside the number under the mouse or the focus. Longer than the window it scrolls on its own
 * and keeps the step in view in sight.
 */
@Component({
  selector: 'app-step-rail',
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    <div
      #railList
      class="-mx-1.5 flex max-h-below-bar-10 flex-col gap-1 overflow-y-auto px-1.5 py-1.5 [scrollbar-color:var(--color-edge)_transparent] [scrollbar-width:thin]"
      (scroll)="hint.set(null)"
    >
      @for (step of steps(); track step.slug) {
        <button
          type="button"
          class="relative grid size-9 shrink-0 place-items-center rounded-rail border-0 bg-transparent p-0 font-mono text-address font-medium text-mist transition-[background-color,color] duration-(--app-press) ease-app hover:bg-quiet hover:text-ink aria-[current=step]:bg-paper aria-[current=step]:font-semibold aria-[current=step]:text-ink aria-[current=step]:shadow-ring"
          [attr.aria-current]="step.number === current() ? 'step' : null"
          [attr.aria-label]="step.label"
          (click)="go.emit(step.number)"
          (mouseenter)="showHint($event, step.name)"
          (mouseleave)="hint.set(null)"
          (focus)="showHint($event, step.name)"
          (blur)="hint.set(null)"
        >
          @if (step.number === 0) {
            <app-icon name="walkthrough" class="size-3.75" />
          } @else {
            <span [class.opacity-45]="step.dimmed">{{ step.number }}</span>
          }
          @if (step.threads) {
            <span
              class="absolute top-1.5 right-1.5 size-1.5 rounded-full"
              [class]="step.threads === 'open' ? 'bg-pencil' : 'bg-edge'"
              aria-hidden="true"
            ></span>
          }
        </button>
      }
    </div>
    @if (hint(); as h) {
      <!-- Outside the list, which scrolls and would cut it off. -->
      <span
        class="pointer-events-none fixed z-5 -translate-y-1/2 rounded-small bg-ink px-2 py-1.25 font-sans text-label font-medium whitespace-nowrap text-paper"
        [style.left.px]="h.left"
        [style.top.px]="h.top"
        aria-hidden="true"
        >{{ h.name }}</span
      >
    }
  `,
})
export class StepRailComponent {
  readonly steps = input.required<readonly RailStep[]>();
  /** The number of the step in view. */
  readonly current = input.required<number>();

  readonly go = output<number>();

  /** The name of the step under the mouse or the focus, and where it stands. */
  readonly hint = signal<{
    readonly name: string;
    readonly left: number;
    readonly top: number;
  } | null>(null);

  private readonly railList =
    viewChild.required<ElementRef<HTMLElement>>('railList');

  constructor() {
    afterRenderEffect(() => {
      const list = this.railList().nativeElement;
      const button = list.children[this.current()];
      if (button === undefined) return;
      list.scrollTop += scrollToShow(
        list.getBoundingClientRect(),
        button.getBoundingClientRect(),
      );
    });
  }

  /** Shows a step's name beside its number; on focus only when it came by keyboard. */
  showHint(event: Event, name: string): void {
    const button = event.currentTarget as HTMLElement;
    if (event.type === 'focus' && !button.matches(':focus-visible')) return;
    const rect = button.getBoundingClientRect();
    this.hint.set({
      name,
      left: rect.right + 8,
      top: rect.top + rect.height / 2,
    });
  }
}
