import type { Overlay, PositionStrategy } from '@angular/cdk/overlay';

const PHONE = '(max-width: 47.5rem)';

/** Whether the page is as narrow as a phone (DESIGN.md "Layout": below 760 px). */
export const isPhone = (document: Document): boolean =>
  document.defaultView?.matchMedia?.(PHONE).matches === true;

/**
 * Where the composer and a thread popover float: under what they are about (else above it, else right-aligned),
 * `gap` pixels away; on phones centred above the comment banner.
 */
export const besideTarget = (
  overlay: Overlay,
  element: Element,
  gap: number,
  phone: boolean,
): PositionStrategy => {
  if (phone)
    return overlay.position().global().centerHorizontally().bottom('66px');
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
