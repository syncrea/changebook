import {
  afterRenderEffect,
  ElementRef,
  inject,
  type Signal,
} from '@angular/core';

import { barHeight } from '../sticky-bar';

/** The nearest ancestor that scrolls vertically, or null for the page itself. */
const scrollParentOf = (element: HTMLElement): HTMLElement | null => {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const overflow = getComputedStyle(at).overflowY;
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      at.scrollHeight > at.clientHeight
    )
      return at;
  }
  return null;
};

const place = (element: HTMLElement, lead: number, top: number): void => {
  const parent = scrollParentOf(element);
  const box = element.getBoundingClientRect();
  if (parent === null) {
    // The page: below the change view's sticky bar too.
    window.scrollTo({
      top: window.scrollY + box.top - top - barHeight(element) - lead,
    });
    return;
  }
  const frame = parent.getBoundingClientRect();
  const offset = parent.scrollTop + box.top - frame.top;
  // Already in the upper half from the top: keep what is above it ("Referenced by", the file's facts) in view.
  parent.scrollTo({
    top: offset < parent.clientHeight / 2 ? 0 : offset - lead,
  });
};

/**
 * Scrolls the nearest scrolling ancestor (or the page) so that `element` sits `lead` px below its top edge, a few
 * lines of context above a marked range (add-web D6). Instant: the reader asked for this place.
 */
export const scrollToLead = (
  element: HTMLElement,
  lead: number,
  top = 0,
): void => {
  place(element, lead, top);
  // Rows above it may only now take their real height (chunks off screen are estimated): place it again.
  requestAnimationFrame(() => place(element, lead, top));
};

/** How many frames {@link whenFound} looks for an element before it gives up (about two seconds). */
const FIND_FRAMES = 120;

/**
 * Calls `then` with the element `find` answers as soon as it is in the page, looking once a frame for a while
 * (lean-version-index D7): a body that renders after its file has loaded and its `@defer` block has run. Answers a
 * function that stops looking.
 */
export const whenFound = (
  find: () => HTMLElement | null,
  then: (element: HTMLElement) => void,
  frames = FIND_FRAMES,
): (() => void) => {
  let frame = 0;
  const look = (left: number): void => {
    const element = find();
    if (element !== null) then(element);
    else if (left > 0) frame = requestAnimationFrame(() => look(left - 1));
  };
  look(frames);
  return () => cancelAnimationFrame(frame);
};

/** Rows of context above a marked range when it scrolls into view (three lines of 20 px). */
export const MARK_LEAD = 60;

/**
 * Scrolls a pane body to its marked range (`[data-mark-first]`) once per reference, after the rows rendered; with
 * nothing marked it leaves the scroll alone. Call in an injection context.
 */
export const followMark = (
  reference: Signal<string>,
  marked: Signal<boolean>,
): void => {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  let scrolledFor: string | undefined;
  afterRenderEffect(() => {
    const ref = reference();
    if (scrolledFor === ref) return;
    const first = host.querySelector<HTMLElement>('[data-mark-first]');
    if (first === null && marked()) return;
    scrolledFor = ref;
    if (first !== null) scrollToLead(first, MARK_LEAD);
  });
};
