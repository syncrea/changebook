/** The file tree's default and narrowest width, and the least the diffs keep beside it (px). */
export const TREE_MIN = 272;
export const DIFFS_MIN = 480;
/** The gap between the tree and the diffs (gap-5). */
const GAP = 20;

/** The localStorage key of the file tree's width. */
export const TREE_WIDTH_KEY = 'changebook.treeWidth';

/**
 * A dragged tree width kept within the Changes tab's width (`room`); null for the default, also when the drag
 * comes back to it.
 */
export const clampTreeWidth = (width: number, room: number): number | null => {
  if (!Number.isFinite(width)) return null;
  const widest = Math.max(TREE_MIN, room - GAP - DIFFS_MIN);
  const clamped = Math.round(Math.min(widest, Math.max(TREE_MIN, width)));
  return clamped === TREE_MIN ? null : clamped;
};

/** The stored width, or null when nothing (or nothing sensible) is stored. */
export const storedTreeWidth = (value: string | null): number | null => {
  if (value === null) return null;
  const width = Number(value);
  return Number.isFinite(width) && width > TREE_MIN ? width : null;
};
