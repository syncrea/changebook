import {
  formatReference,
  type LineRange,
  type Reference,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { parsedOf } from '../../data/references';
import { placedTarget } from '../../data/threads.store';

/** A line target: a `patch:` or `code:` reference with lines. */
export type LineTarget = Extract<Reference, { kind: 'patch' | 'code' }> & {
  readonly lines: LineRange;
};

/** The reference as a line target, or undefined when it names no lines. */
export const lineTargetOf = (ref: string): LineTarget | undefined => {
  const parsed = parsedOf(ref);
  return (parsed?.kind === 'patch' || parsed?.kind === 'code') &&
    parsed.lines !== undefined
    ? (parsed as LineTarget)
    : undefined;
};

/**
 * The range from the line `from` (where a drag or Shift-click started) to the line `to` (add-web D9): in one file,
 * on the side of `from`, in either direction. Undefined when `to` is in another file or on the other side (a
 * deleted line inside a drag over added ones): such lines are passed over, not part of the anchor.
 */
export const spanRange = (from: string, to: string): string | undefined => {
  const a = lineTargetOf(from);
  const b = lineTargetOf(to);
  if (
    a === undefined ||
    b === undefined ||
    a.kind !== b.kind ||
    a.path !== b.path ||
    a.lines.side !== b.lines.side
  )
    return undefined;
  const first = Math.min(a.lines.first, b.lines.first);
  const last = Math.max(a.lines.last, b.lines.last);
  return formatReference({ ...a, lines: { side: a.lines.side, first, last } });
};

/** Whether the single line `line` lies inside the range `range` (same file, side and kind). */
export const lineInRange = (line: string, range: string): boolean => {
  const l = lineTargetOf(line);
  const r = lineTargetOf(range);
  return (
    l !== undefined &&
    r !== undefined &&
    l.kind === r.kind &&
    l.path === r.path &&
    l.lines.side === r.lines.side &&
    l.lines.first >= r.lines.first &&
    l.lines.last <= r.lines.last
  );
};

/**
 * The element reference a thread's pin and dock sit on: its placed target, or for a range of lines the range's
 * last line (a diff renders one target per line, and the thread reads after the code it is about).
 */
export const pinTargetOf = (ref: string): string => {
  const line = lineTargetOf(ref);
  if (line === undefined || line.lines.first === line.lines.last) return ref;
  return formatReference({
    ...line,
    lines: {
      side: line.lines.side,
      first: line.lines.last,
      last: line.lines.last,
    },
  });
};

/**
 * The line targets under which a diff docks threads (add-web D9, "Threads dock beside their code"): for every
 * thread placed on lines of `path` (not outdated, resolved ones only with `showResolved`), its pin line. The
 * code view renders a `data-cb-dock` slot right after each of these lines.
 */
export const dockLinesOf = (
  threads: readonly Thread[],
  path: string,
  showResolved = false,
): ReadonlySet<string> =>
  new Set(
    threads
      .filter(
        (t) =>
          t.placement.result !== 'outdated' &&
          (showResolved || t.state === 'open'),
      )
      .map((t) => placedTarget(t))
      .filter((ref) => lineTargetOf(ref)?.path === path)
      .map(pinTargetOf),
  );
