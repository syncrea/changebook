import {
  diffSide,
  findTouchedFile,
  readTarget,
  type ItemParent,
  type ResolveSource,
} from '../index/resolve.js';
import type {
  FilePart,
  FileSummary,
  Target,
  VersionSource,
} from '../index/types.js';
import type { Option } from '../markdown/items.js';
import {
  formatItem,
  formatReference,
  parseTarget,
  type LineRange,
  type PartPath,
  type Reference,
  type Side,
} from '../references/parse.js';
import { err, ok, type Result } from '../result.js';
import { ITEM_SIMILARITY, wordSimilarity } from './follow.js';
import { familyOf, placePart } from './place-part.js';
import { placeWalk } from './place-walk.js';
import { findEqual, type Placement, type PlaceSource } from './placement.js';
import { QUOTE_CONTEXT, type Anchor, type TextQuote } from './schema.js';

export { ITEM_SIMILARITY, wordSimilarity } from './follow.js';
export type { Placement, PlaceSource } from './placement.js';
export * from './schema.js';

/** Why an anchor cannot be made. */
export interface AnchorProblem {
  readonly code:
    | 'unresolved-reference'
    | 'bad-reference'
    | 'not-loaded'
    | 'quote-not-found';
  readonly reason: string;
}

const normalize = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Whether a quote's text occurs in a target's text (whitespace runs count as one space). */
export const quoteFound = (quote: TextQuote, text: string): boolean =>
  normalize(text).includes(normalize(quote.exact));

/** The quote of a selection: the exact text and up to 32 characters around it. */
export const quoteOf = (
  text: string,
  start: number,
  end: number,
): TextQuote => ({
  exact: text.slice(start, end),
  prefix: text.slice(Math.max(0, start - QUOTE_CONTEXT), start),
  suffix: text.slice(end, end + QUOTE_CONTEXT),
});

/**
 * The snapshot of a target in a version: its text, after checking that the target resolves and that the quote,
 * if any, occurs in it. The server takes snapshots itself; the client's idea of the text is not trusted.
 */
export const snapshotOf = (
  source: VersionSource,
  target: string,
  quote?: TextQuote,
): Result<string, AnchorProblem> => {
  const resolved = readTarget(source, source.parts, target);
  if (!resolved.ok)
    return err({ code: resolved.error.code, reason: resolved.error.reason });
  if (quote !== undefined && !quoteFound(quote, resolved.value.text))
    return err({
      code: 'quote-not-found',
      reason: 'the quoted text is not in the target',
    });
  return ok(resolved.value.text);
};

/** What the server keeps of a target in an anchor: its text and, for a decision, its options. */
export interface AnchorParts {
  readonly snapshot: string;
  readonly options?: readonly Option[];
}

/**
 * The snapshot and the options of a target in a version (add-list-items-and-quick-decisions D7), after checking
 * that the target resolves and that the quote, if any, occurs in it.
 */
export const anchorPartsOf = (
  source: VersionSource,
  target: string,
  quote?: TextQuote,
): Result<AnchorParts, AnchorProblem> => {
  const snapshot = snapshotOf(source, target, quote);
  if (!snapshot.ok) return snapshot;
  const resolved = readTarget(source, source.parts, target);
  const options = resolved.ok ? resolved.value.options : undefined;
  return ok({
    snapshot: snapshot.value,
    ...(options === undefined ? {} : { options }),
  });
};

const sameOptions = (
  a: readonly Option[],
  b: readonly Option[] | undefined,
): boolean =>
  b !== undefined &&
  a.length === b.length &&
  a.every((o, i) => o.id === b[i]?.id && o.label === b[i]?.label);

type ItemRef = Extract<Reference, { kind: 'walk' | 'spec' | 'openspec' }> & {
  readonly item: readonly number[];
};

/** The item targets of a parent (`<parent>~…`), in document order. */
const itemsUnder = (
  targets: readonly Target[],
  parent: string,
): readonly Target[] =>
  targets.filter((t) => t.kind === 'item' && t.ref.startsWith(`${parent}~`));

/** Places an anchor on a list item (D3): its parent first, then equal text, similar text, the same path. */
const placeItem = (
  anchor: Anchor,
  ref: ItemRef,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  const { item, ...bare } = ref;
  const parentRef = formatReference(bare);
  const fromParent = readTarget(from, from.parts, parentRef);
  const parent = placeOther(
    {
      version: anchor.version,
      target: parentRef,
      snapshot: fromParent.ok ? fromParent.value.text : '',
    },
    bare,
    from,
    to,
  );
  const path = formatItem(item);
  const elsewhere = (): Placement | undefined => {
    const found = to.targets.find(
      (t) =>
        t.kind === 'item' &&
        t.text === anchor.snapshot &&
        t.ref.startsWith(familyOf(ref)),
    );
    return found === undefined
      ? undefined
      : { result: 'moved', target: found.ref };
  };
  if (parent.result === 'outdated' || parent.target === undefined)
    return elsewhere() ?? { result: 'outdated' };
  const placedParent = parent.target;
  const candidates = itemsUnder(to.targets, placedParent);
  const oldAt = itemsUnder(from.targets, parentRef).findIndex(
    (t) => t.ref === anchor.target,
  );
  const nearest = (found: readonly Target[]): Target | undefined =>
    found.reduce<Target | undefined>(
      (best, t) =>
        best === undefined ||
        Math.abs(candidates.indexOf(t) - oldAt) <
          Math.abs(candidates.indexOf(best) - oldAt)
          ? t
          : best,
      undefined,
    );
  const samePath = candidates.find((t) => t.ref === `${placedParent}${path}`);
  if (samePath !== undefined && samePath.text === anchor.snapshot)
    return {
      result: samePath.ref === anchor.target ? 'same' : 'moved',
      target: samePath.ref,
    };
  const equal = nearest(candidates.filter((t) => t.text === anchor.snapshot));
  if (equal !== undefined) return { result: 'moved', target: equal.ref };
  const other = elsewhere();
  if (other !== undefined) return other;
  const scored = candidates.map((t) => ({
    t,
    score: wordSimilarity(anchor.snapshot, t.text),
  }));
  const best = Math.max(ITEM_SIMILARITY, ...scored.map((s) => s.score));
  const similar = nearest(
    scored.filter((s) => s.score >= best).map((s) => s.t),
  );
  if (similar !== undefined) return { result: 'changed', target: similar.ref };
  return samePath === undefined
    ? { result: 'outdated' }
    : { result: 'changed', target: samePath.ref };
};

type LineRef = Extract<Reference, { kind: 'patch' | 'code' }> & {
  readonly lines: LineRange;
};

/** The touched file of a later version that continues a file of an earlier one (following a rename). */
const followFile = (
  from: ResolveSource,
  to: ResolveSource,
  path: string,
): FileSummary | undefined => {
  const before = findTouchedFile(from, path);
  const names = [path, before?.path, before?.oldPath].filter(
    (p): p is string => p !== undefined,
  );
  return (
    to.files.find((f) => names.includes(f.path)) ??
    to.files.find((f) => f.oldPath !== undefined && names.includes(f.oldPath))
  );
};

/** A file's parts in the later version; placing without them would answer wrong, so it is a caller's bug. */
const partOf = (to: PlaceSource, path: string): FilePart => {
  const part = to.parts(path);
  if (part === undefined)
    throw new Error(
      `placeAnchor: the parts of ${path} are not loaded (see placementFiles)`,
    );
  return part;
};

const lineMap = (content: string | undefined): ReadonlyMap<number, string> => {
  if (content === undefined) return new Map();
  const lines = content.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return new Map(lines.map((line, i) => [i + 1, line]));
};

/** Whether a path is a context file of a version: bundled for context and not touched (add-plan-phase D4). */
const isContext = (source: ResolveSource, path: string): boolean =>
  findTouchedFile(source, path) === undefined && source.context.includes(path);

/** The lines a line reference can name in a later version, the file's path there and the side. */
interface LineFile {
  readonly path: string;
  readonly side: Side;
  readonly lines: ReadonlyMap<number, string>;
}

/**
 * The lines a line reference can name in a later version: the diff's side for `patch:`, the whole content for
 * `code:`; a context file's lines in the file's after-content once it is touched, or in its context copy
 * (add-plan-phase D7).
 */
const lineFileOf = (
  from: ResolveSource,
  to: PlaceSource,
  ref: LineRef,
): LineFile | undefined => {
  const file = followFile(from, to, ref.path);
  if (ref.kind === 'patch') {
    if (file === undefined) return undefined;
    const diff = partOf(to, file.path).diff;
    return {
      path: file.path,
      side: ref.lines.side,
      lines: diff === undefined ? new Map() : diffSide(diff, ref.lines.side),
    };
  }
  const side: Side = isContext(from, ref.path) ? 'new' : ref.lines.side;
  if (file !== undefined)
    return {
      path: file.path,
      side,
      lines: lineMap(partOf(to, file.path).contents?.[side]),
    };
  return to.context.includes(ref.path)
    ? {
        path: ref.path,
        side: 'new',
        lines: lineMap(partOf(to, ref.path).contents?.new),
      }
    : undefined;
};

/** Places line anchors: the same lines, else the snapshot's lines nearest to the old place, else changed. */
const placeLines = (
  anchor: Anchor,
  ref: LineRef,
  from: ResolveSource,
  to: PlaceSource,
): Placement => {
  const file = lineFileOf(from, to, ref);
  if (file === undefined) return { result: 'outdated' };
  const { lines } = file;
  const wanted = anchor.snapshot.split('\n');
  const length = ref.lines.last - ref.lines.first + 1;
  const at = (first: number): string =>
    formatReference({
      ...ref,
      path: file.path,
      lines: { side: file.side, first, last: first + length - 1 },
    });
  const matches = (first: number): boolean =>
    wanted.every((line, i) => lines.get(first + i) === line);
  if (file.path === ref.path && matches(ref.lines.first))
    return { result: 'same', target: at(ref.lines.first) };
  const candidates = [...lines.keys()].filter(matches);
  if (candidates.length > 0) {
    const nearest = candidates.reduce((best, n) =>
      Math.abs(n - ref.lines.first) < Math.abs(best - ref.lines.first)
        ? n
        : best,
    );
    return {
      result:
        nearest === ref.lines.first && file.path === ref.path
          ? 'same'
          : 'moved',
      target: at(nearest),
    };
  }
  const still = readTarget(to, to.parts, at(ref.lines.first));
  return still.ok
    ? { result: 'changed', target: still.value.ref }
    : { result: 'outdated' };
};

/** Places a walkthrough step, block or node, a spec, a section, a task: same, moved by equal text, changed, outdated. */
const placeOther = (
  anchor: Anchor,
  ref: Reference,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  if (ref.kind === 'walk') return placeWalk(anchor, ref, from, to);
  const here = readTarget(to, to.parts, anchor.target);
  if (here.ok && here.value.text === anchor.snapshot)
    return { result: 'same', target: here.value.ref };
  if (here.ok) {
    const moved = findEqual(anchor, ref, to.targets, here.value.kind);
    return moved ?? { result: 'changed', target: here.value.ref };
  }
  return findEqualAnyKind(anchor, to.targets) ?? { result: 'outdated' };
};

const findEqualAnyKind = (
  anchor: Anchor,
  targets: readonly Target[],
): Placement | undefined => {
  const parsed = parseTarget(anchor.target);
  const family = parsed.ok ? parsed.value.kind : undefined;
  const found = targets.find(
    (t) => t.text === anchor.snapshot && t.ref.startsWith(`${family}:`),
  );
  return found === undefined
    ? undefined
    : { result: 'moved', target: found.ref };
};

/**
 * The files of the later version whose parts placing an anchor reads (lean-version-index D4): for a `patch:` or
 * `code:` target the file it continues as (following a rename), or its context file. Load them into `to`'s parts
 * before {@link placeAnchor}. Placing reads no file of the earlier version, and none for a target that is not a
 * file.
 */
export const placementFiles = (
  target: string,
  from: ResolveSource,
  to: ResolveSource,
): readonly string[] => {
  const parsed = parseTarget(target);
  if (!parsed.ok) return [];
  const ref = parsed.value;
  if (ref.kind !== 'patch' && ref.kind !== 'code') return [];
  const file = followFile(from, to, ref.path);
  if (file !== undefined) return [file.path];
  return ref.kind === 'code' && to.context.includes(ref.path) ? [ref.path] : [];
};

/** Places a table row, message or note: its parent as any target, then the part in what continues it. */
const placeInParent = (
  anchor: Anchor,
  ref: ItemParent & { readonly part: PartPath },
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  const { part: _part, ...parent } = ref;
  const target = formatReference(parent);
  const old = readTarget(from, from.parts, target);
  const placed = placeOther(
    {
      version: anchor.version,
      target,
      snapshot: old.ok ? old.value.text : '',
    },
    parent,
    from,
    to,
  );
  return placePart(anchor, ref, placed.target, from, to);
};

/** Places a parsed target by its kind, before its quote and options are looked at. */
const placeReference = (
  anchor: Anchor,
  ref: Reference,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  if (ref.kind === 'patch' || ref.kind === 'code')
    return ref.lines !== undefined
      ? placeLines(anchor, ref as LineRef, from, to)
      : placeFile(anchor, ref, from, to);
  if ('item' in ref && ref.item !== undefined)
    return placeItem(anchor, ref as ItemRef, from, to);
  if ('part' in ref && ref.part !== undefined)
    return placeInParent(anchor, { ...ref, part: ref.part }, from, to);
  return placeOther(anchor, ref, from, to);
};

/**
 * Places an anchor of one version into a later one (add-bundle-format D13): `same`, `moved` (with the new
 * target), `changed` or `outdated`; a list item by its parent, then its text (add-list-items-and-quick-decisions
 * D3); a table row, message or note by its parent, then by comparing the lists (add-rows-and-diagram-parts D7). A quote not found in the placed target, or options that differ from the placed target's, turn `same` and
 * `moved` into `changed`. Pure and deterministic.
 */
export const placeAnchor = (
  anchor: Anchor,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  const parsed = parseTarget(anchor.target);
  if (!parsed.ok) return { result: 'outdated' };
  const placement = placeReference(anchor, parsed.value, from, to);
  if (
    (placement.result === 'same' || placement.result === 'moved') &&
    placement.target !== undefined &&
    (anchor.quote !== undefined || anchor.options !== undefined)
  ) {
    const placed = readTarget(to, to.parts, placement.target);
    if (
      !placed.ok ||
      (anchor.quote !== undefined &&
        !quoteFound(anchor.quote, placed.value.text)) ||
      (anchor.options !== undefined &&
        !sameOptions(anchor.options, placed.value.options))
    )
      return { result: 'changed', target: placement.target };
  }
  return placement;
};

/** Places an anchor on a whole file's diff or content, following a rename. */
const placeFile = (
  anchor: Anchor,
  ref: Extract<Reference, { kind: 'patch' | 'code' }>,
  from: ResolveSource,
  to: PlaceSource,
): Placement => {
  const path =
    followFile(from, to, ref.path)?.path ??
    (ref.kind === 'code' && to.context.includes(ref.path)
      ? ref.path
      : undefined);
  if (path === undefined) return { result: 'outdated' };
  partOf(to, path);
  const target = formatReference({ ...ref, path } as Reference);
  const placed = readTarget(to, to.parts, target);
  if (!placed.ok) return { result: 'outdated' };
  if (placed.value.text === anchor.snapshot)
    return {
      result: path === ref.path ? 'same' : 'moved',
      target: placed.value.ref,
    };
  return { result: 'changed', target: placed.value.ref };
};
