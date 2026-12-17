import { Directive, ElementRef, inject, input, output } from '@angular/core';

/** The step of one arrow key on a resize handle (px). */
const NUDGE = 24;

/**
 * A handle on the edge of a column that resizes it (a `separator`, keyboard focusable): dragging it, or its arrow
 * keys, emit the column's new width in px; a double click emits null, back to the default. The column is the
 * handle's parent element; `edge` names the side the handle sits on, so dragging away from the column widens it.
 * The host clamps and keeps the width. Give the handle an `aria-label` and its place and size.
 *
 * ```html
 * <div appResizeHandle edge="right" aria-label="Resize the file tree" class="absolute inset-y-0 -right-3.5 w-2"
 *   (widthChange)="resize($event)"></div>
 * ```
 */
@Directive({
  selector: '[appResizeHandle]',
  host: {
    class: 'cursor-col-resize touch-none',
    role: 'separator',
    'aria-orientation': 'vertical',
    tabindex: '0',
    '(pointerdown)': 'start($event)',
    '(keydown.arrowleft)': 'nudge(-1)',
    '(keydown.arrowright)': 'nudge(1)',
    '(dblclick)': 'widthChange.emit(null)',
  },
})
export class ResizeHandleDirective {
  /** The column's side the handle sits on. */
  readonly edge = input.required<'left' | 'right'>();
  /** A new width in px; null to go back to the default. */
  readonly widthChange = output<number | null>();

  readonly #handle = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  start(event: PointerEvent): void {
    event.preventDefault();
    const handle = this.#handle;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = this.#width();
    const move = (moved: PointerEvent): void =>
      this.widthChange.emit(startWidth + this.#outward(moved.clientX - startX));
    const end = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  /** An arrow key: one step to the left (-1) or right (1). */
  nudge(direction: -1 | 1): void {
    this.widthChange.emit(this.#width() + this.#outward(direction * NUDGE));
  }

  /** A move along x as growth of the column. */
  #outward(dx: number): number {
    return this.edge() === 'right' ? dx : -dx;
  }

  #width(): number {
    return this.#handle.parentElement?.getBoundingClientRect().width ?? 0;
  }
}
