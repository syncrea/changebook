import {
  findPatchFile,
  parseTarget,
  type BundleIndex,
  type LineRange,
  type PatchFile,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { DiffMark } from '../../shared/diff/diff-rows';

/** Files with more diff lines than this start collapsed (add-web D6). */
export const LARGE_DIFF = 1000;
/** Files after this many start collapsed. */
export const OPEN_FILES = 20;

/** The number of lines a file's diff shows. */
export const diffLines = (file: PatchFile): number =>
  file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0);

/** Whether a file starts collapsed: a large diff, or past the twentieth file. */
export const startsCollapsed = (file: PatchFile, position: number): boolean =>
  position >= OPEN_FILES || diffLines(file) > LARGE_DIFF;

/**
 * The open threads (drafts included) on each touched file, on its diff, its lines or its whole content, and on each
 * context file (add-plan-phase D6) by its path.
 */
export const openThreadsByFile = (
  index: BundleIndex,
  threads: readonly Thread[],
): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>();
  for (const thread of threads) {
    if (thread.state !== 'open' || thread.placement.result === 'outdated')
      continue;
    const parsed = parseTarget(thread.placement.target ?? thread.anchor.target);
    if (
      !parsed.ok ||
      (parsed.value.kind !== 'patch' && parsed.value.kind !== 'code')
    )
      continue;
    const file = findPatchFile(index, parsed.value.path);
    const path =
      file?.path ??
      (parsed.value.kind === 'code' && index.context.includes(parsed.value.path)
        ? parsed.value.path
        : undefined);
    if (path !== undefined) counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return counts;
};

/** A place in the Changes tab: a file, how to show it, and what to mark. */
export interface ChangesPlace {
  readonly path: string;
  /** The diff (`patch:`) or the whole file (`code:`). */
  readonly view: 'patch' | 'code';
  readonly mark: DiffMark;
}

/** The place a `?at=` reference names in the Changes tab, or null when it names no touched file. */
export const placeOf = (
  index: BundleIndex,
  at: string | null,
): ChangesPlace | null => {
  if (at === null) return null;
  const parsed = parseTarget(at);
  if (!parsed.ok) return null;
  const ref = parsed.value;
  if (ref.kind !== 'patch' && ref.kind !== 'code') return null;
  const file = findPatchFile(index, ref.path);
  if (file === undefined) return null;
  const mark: DiffMark =
    ref.lines !== undefined
      ? { lines: ref.lines }
      : ref.kind === 'patch' && ref.hunk !== undefined
        ? { hunk: ref.hunk }
        : null;
  return { path: file.path, view: ref.kind, mark };
};

/** The lines a place marks, when it marks lines. */
export const markedLines = (place: ChangesPlace | null): LineRange | null =>
  place?.mark !== null && place?.mark !== undefined && 'lines' in place.mark
    ? place.mark.lines
    : null;

/** The file `step` places after `current` in `order` (`j`/`k`), staying at the ends. */
export const stepFile = (
  order: readonly string[],
  current: string | null,
  step: 1 | -1,
): string | undefined => {
  if (order.length === 0) return undefined;
  const at = current === null ? -1 : order.indexOf(current);
  if (at === -1) return step === 1 ? order[0] : order.at(-1);
  return order[Math.min(order.length - 1, Math.max(0, at + step))];
};
