import {
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';

import { canonicalOf } from './walk-view';

/** A reference asked for from rendered content. */
export interface RefRequest {
  readonly ref: string;
  readonly event: MouseEvent | KeyboardEvent;
}

/** A reference hovered long enough for its preview, and where its chip sits. */
export interface RefPreview {
  readonly ref: string;
  readonly rect: DOMRect;
}

/** How long a pointer rests on a reference before its preview shows (D4). */
export const PREVIEW_DELAY = 400;

const refElement = (
  target: EventTarget | null,
): HTMLElement | SVGElement | null =>
  target instanceof Element
    ? target.closest<HTMLElement | SVGElement>('[data-ref]')
    : null;

/**
 * Makes the references inside rendered content work (add-web D4, D5): chips and diagram nodes carry `data-ref`
 * (from `renderMarkdown` and the diagram's marks); a click or Enter asks for the reference (`openRef`, with the
 * event, so Ctrl/Cmd-click opens its tab), resting the pointer 400 ms asks for a preview, and the reference open
 * in the pane marks its chips (`aria-expanded`, the highlighter) and its nodes (`.cb-active`), also in content
 * that renders later (Mermaid).
 *
 * ```html
 * <div appRefLinks [activeRef]="refs.ref()" (openRef)="…" (previewRef)="…">…</div>
 * ```
 */
@Directive({
  selector: '[appRefLinks]',
  host: {
    '(click)': 'click($event)',
    '(keydown.enter)': 'enter($event)',
    '(pointerover)': 'over($event)',
    '(pointerout)': 'out($event)',
    '(focusout)': 'previewRef.emit(null)',
  },
})
export class RefLinksDirective {
  /** The reference open in the context pane, as in the URL. */
  readonly activeRef = input<string | null>(null);
  /** False while clicks belong to someone else (comment mode); Alt-click still follows. */
  readonly follow = input(true);

  readonly openRef = output<RefRequest>();
  readonly previewRef = output<RefPreview | null>();

  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  #timer: ReturnType<typeof setTimeout> | undefined;
  #hovered: Element | null = null;

  constructor() {
    const observer = new MutationObserver(() => this.#mark());
    observer.observe(this.#host.nativeElement, {
      childList: true,
      subtree: true,
    });
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      clearTimeout(this.#timer);
    });
    effect(() => {
      this.activeRef();
      this.#mark();
    });
  }

  click(event: MouseEvent): void {
    const element = refElement(event.target);
    const ref = element?.getAttribute('data-ref');
    if (ref === null || ref === undefined) return;
    // Middle clicks and Shift (a new window) stay the browser's; the chip's href is `?ref=…`.
    if (event.button !== 0 || event.shiftKey) return;
    event.preventDefault();
    clearTimeout(this.#timer);
    this.previewRef.emit(null);
    if (!this.follow() && !event.altKey) return;
    this.openRef.emit({ ref, event });
  }

  /**
   * Asks for a reference activated outside the host's content: a linked node in a figure's full-screen viewer,
   * which the page follows as a click or Enter on the node here (comment mode aside: the viewer has none).
   */
  request(ref: string, event: MouseEvent | KeyboardEvent): void {
    clearTimeout(this.#timer);
    this.previewRef.emit(null);
    this.openRef.emit({ ref, event });
  }

  enter(event: Event): void {
    const element = refElement(event.target);
    // Links handle Enter themselves (a click); diagram nodes are groups with role="link".
    if (element === null || element instanceof HTMLAnchorElement) return;
    const ref = element.getAttribute('data-ref');
    if (ref === null || !this.follow()) return;
    event.preventDefault();
    this.openRef.emit({ ref, event: event as KeyboardEvent });
  }

  over(event: PointerEvent): void {
    const element = refElement(event.target);
    if (element === this.#hovered) return;
    this.#hovered = element;
    clearTimeout(this.#timer);
    if (element === null || event.pointerType === 'touch') return;
    const ref = element.getAttribute('data-ref');
    if (ref === null) return;
    this.#timer = setTimeout(
      () =>
        this.previewRef.emit({ ref, rect: element.getBoundingClientRect() }),
      PREVIEW_DELAY,
    );
  }

  out(event: PointerEvent): void {
    const to = refElement(event.relatedTarget);
    if (to !== null && to === this.#hovered) return;
    this.#hovered = null;
    clearTimeout(this.#timer);
    this.previewRef.emit(null);
  }

  /** Marks the chips and nodes of the open reference (The One Highlighter Rule: only those). */
  #mark(): void {
    const active = canonicalOf(this.activeRef());
    for (const element of Array.from(
      this.#host.nativeElement.querySelectorAll(
        '[data-ref], :is(g, tr, li)[data-cb-target]',
      ),
    )) {
      // A chip or node linking the open reference, or the part that is the open reference (`walk:…/<node>`, `~r3`).
      const on =
        active !== undefined &&
        (element.getAttribute('data-ref') === active ||
          element.getAttribute('data-cb-target') === active);
      if (element instanceof HTMLAnchorElement) {
        if (element.getAttribute('aria-expanded') !== String(on))
          element.setAttribute('aria-expanded', String(on));
      } else if (element.classList.contains('cb-active') !== on)
        element.classList.toggle('cb-active', on);
    }
  }
}
