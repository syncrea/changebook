import type { Overlay, PositionStrategy } from '@angular/cdk/overlay';

import { FIGURE_ATTR } from '../figure/figure-comments';
import { barHeight } from '../sticky-bar';

const PHONE = '(max-width: 47.5rem)';

/** Whether the page is as narrow as a phone (DESIGN.md "Layout": below 760 px). */
export const isPhone = (document: Document): boolean =>
  document.defaultView?.matchMedia?.(PHONE).matches === true;

/**
 * Where the composer and a thread popover float: under what they are about (else above it, else right-aligned),
 * `gap` pixels away; on phones centred above the comment banner, or right above the keyboard, which covers the banner (the wrapper of these
 * overlays ends at the keyboard, styles.css).
 */
export const besideTarget = (
  overlay: Overlay,
  element: Element,
  gap: number,
  phone: boolean,
): PositionStrategy => {
  if (phone)
    return overlay
      .position()
      .global()
      .centerHorizontally()
      .bottom('max(8px, calc(66px - var(--keyboard, 0px)))');
  return overlay
    .position()
    .flexibleConnectedTo(element)
    .withFlexibleDimensions(false)
    .withPush(true)
    .withViewportMargin(12)
    .withPositions([
      {
        originX: 'start',
        originY: 'bottom',
        overlayX: 'start',
        overlayY: 'top',
        offsetY: gap,
      },
      {
        originX: 'start',
        originY: 'top',
        overlayX: 'start',
        overlayY: 'bottom',
        offsetY: -gap,
      },
      {
        originX: 'end',
        originY: 'bottom',
        overlayX: 'end',
        overlayY: 'top',
        offsetY: gap,
      },
    ]);
};

/**
 * Scrolls what is commented on back into view after a phone's keyboard pushed the composer up: above the composer
 * and below the sticky bar, or, with the composer docked in the pane, into the pane's own view. In a figure viewed
 * large the figure moves up instead (`lift`).
 */
export const keepInView = (
  composing: { readonly element: Element; readonly docked: boolean } | null,
  lift: ((by: number) => void) | null,
): void => {
  if (composing === null || !isPhone(document)) return;
  const { element, docked } = composing;
  requestAnimationFrame(() => {
    const composer = document.querySelector('app-composer');
    if (composer === null || !element.isConnected) return;
    if (docked) {
      element.scrollIntoView({ block: 'nearest' });
      return;
    }
    const box = element.getBoundingClientRect();
    const hidden = box.bottom + 12 - composer.getBoundingClientRect().top;
    const room = box.top - barHeight(element) - 12;
    const by = Math.min(hidden, room);
    if (by <= 0) return;
    if (element.closest(`[${FIGURE_ATTR}]`) !== null) lift?.(by);
    else window.scrollBy(0, by);
  });
};
