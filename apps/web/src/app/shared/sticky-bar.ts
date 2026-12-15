import {
  afterRenderEffect,
  DestroyRef,
  inject,
  signal,
  type Signal,
} from '@angular/core';

/**
 * The height of the change view's sticky bar as `element` sees it (the CSS custom property `--bar-h`, set by the
 * change page, DESIGN.md "Layout"): what a scroll to a place leaves free at the top. 0 outside the change view.
 */
export const barHeight = (element: Element): number => {
  const value = Number.parseFloat(
    getComputedStyle(element).getPropertyValue('--bar-h'),
  );
  return Number.isFinite(value) && value > 0 ? value : 0;
};

/** What {@link scrolledOut} reads of an `IntersectionObserverEntry`. */
export interface Crossing {
  readonly isIntersecting: boolean;
  readonly boundingClientRect: { readonly bottom: number };
  readonly rootBounds: { readonly top: number } | null;
}

/**
 * Whether the observed element has left the viewport over its top edge (scrolled past), as opposed to being in
 * view or still below the fold.
 */
export const scrolledOut = (entry: Crossing): boolean =>
  !entry.isIntersecting &&
  entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0);

/**
 * True while the element `target` gives (a signal read) has scrolled out over the top of the viewport (the change header, so the
 * sticky bar reveals the title). Follows `target` as it comes and goes; call in an injection context.
 */
export const observeScrolledOut = (
  target: () => Element | undefined,
): Signal<boolean> => {
  const out = signal(false);
  let watched: Element | undefined;
  let observer: IntersectionObserver | undefined;
  afterRenderEffect(() => {
    const element = target();
    if (element === watched) return;
    observer?.disconnect();
    watched = element;
    if (element === undefined || typeof IntersectionObserver === 'undefined') {
      out.set(false);
      return;
    }
    observer = new IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (last !== undefined) out.set(scrolledOut(last));
    });
    observer.observe(element);
  });
  inject(DestroyRef).onDestroy(() => observer?.disconnect());
  return out.asReadonly();
};
