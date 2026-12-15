/** The narrowest the pane may be dragged to, and the least the story keeps beside it (px). */
export const PANE_MIN = 360;
export const STORY_MIN = 480;
/** The rail, the gaps and the gutters beside story and pane at 1280 px and wider (52 + 2 × 20 + 2 × 32). */
const CHROME = 156;

/** The localStorage key of the pane's width. */
export const PANE_WIDTH_KEY = 'changebook.paneWidth';

/** A dragged pane width kept within what the screen allows; null for the default (the rest beside the story). */
export const clampPaneWidth = (
  width: number,
  viewport: number,
): number | null => {
  if (!Number.isFinite(width)) return null;
  const widest = Math.max(PANE_MIN, viewport - CHROME - STORY_MIN);
  return Math.round(Math.min(widest, Math.max(PANE_MIN, width)));
};

/** The stored width, or null when nothing (or nothing sensible) is stored. */
export const storedPaneWidth = (value: string | null): number | null => {
  if (value === null) return null;
  const width = Number(value);
  return Number.isFinite(width) && width >= PANE_MIN ? width : null;
};
