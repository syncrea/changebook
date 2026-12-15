import {
  backlinksOf,
  findTouchedFile,
  locateReference,
  NO_PARTS,
  parseTarget,
  readTarget,
  type Reference,
  type ReferenceKind,
  type TargetKind,
  type VersionIndex,
} from '@changebook/format';

/** The tabs of the change view (`?tab=`, D2). */
export type ChangeTab = 'walkthrough' | 'changes' | 'spec' | 'feedback';

/** The tabs in their order (keys `1`–`4`). */
export const CHANGE_TABS: readonly ChangeTab[] = [
  'walkthrough',
  'changes',
  'spec',
  'feedback',
];

/** The tab of a `?tab=` value; the walkthrough for anything else. */
export const tabOf = (value: string | null | undefined): ChangeTab =>
  CHANGE_TABS.includes(value as ChangeTab)
    ? (value as ChangeTab)
    : 'walkthrough';

/** The tab a reference's target lives in ("Open in its tab"): diffs and code in Changes, OpenSpec in Spec. */
export const homeTabOf = (kind: ReferenceKind): ChangeTab => {
  switch (kind) {
    case 'patch':
    case 'code':
      return 'changes';
    case 'spec':
    case 'openspec':
      return 'spec';
    default:
      return 'walkthrough';
  }
};

/** A reference parsed, or `undefined` when it is not one. */
export const parsedOf = (ref: string): Reference | undefined => {
  const parsed = parseTarget(ref);
  return parsed.ok ? parsed.value : undefined;
};

/**
 * Whether `ref` names a file the story refers to that the change does not touch (a context file, add-plan-phase
 * D4): shown whole in the pane, it has no place of its own in the Changes tab's diffs.
 */
export const isContextReference = (
  index: VersionIndex,
  ref: Reference,
): boolean =>
  ref.kind === 'code' &&
  findTouchedFile(index, ref.path) === undefined &&
  index.context.includes(ref.path);

/**
 * The file whose parts a reference's text needs (lean-version-index D7): a touched file's path after the change,
 * or a context file's; undefined for a reference that is not a file's or does not resolve.
 */
export const fileOf = (
  index: VersionIndex,
  ref: string,
): string | undefined => {
  const located = locateReference(index, ref);
  return located.ok ? located.value.path : undefined;
};

const lineText = (first: number, last: number): string =>
  first === last ? `Line ${first}` : `Lines ${first}–${last}`;

/** What the context pane's head says about a reference: its address in mono and a line under it. */
export interface PaneHeading {
  readonly kind: ReferenceKind;
  /** The address: a path, a capability, a document. */
  readonly title: string;
  /** "Lines 18–31 · new side", "Requirement 'Greet by name'", or why it does not resolve. */
  readonly subtitle: string;
  /** False when the reference does not resolve in this version. */
  readonly found: boolean;
}

const titleOf = (ref: Reference): string => {
  switch (ref.kind) {
    case 'patch':
    case 'code':
    case 'asset':
      return ref.path;
    case 'spec':
      return `${ref.capability}/spec.md`;
    case 'openspec':
      return `${ref.document}.md`;
    case 'walk':
      return ref.step === 'intro' ? 'Walkthrough' : `Step ${ref.step}`;
    case 'bundle':
      return 'The change';
  }
};

const subtitleOf = (
  ref: Reference,
  label: string,
  unchanged: boolean,
): string => {
  if (unchanged)
    return ref.kind === 'code' && ref.lines !== undefined
      ? `${lineText(ref.lines.first, ref.lines.last)} · unchanged`
      : 'The whole file · unchanged';
  if ((ref.kind === 'patch' || ref.kind === 'code') && ref.lines !== undefined)
    return `${lineText(ref.lines.first, ref.lines.last)} · ${ref.lines.side === 'new' ? 'new' : 'old'} side`;
  if (ref.kind === 'patch') return 'The whole diff';
  if (ref.kind === 'code') return 'The whole file';
  return label;
};

/** The pane head of a reference in a version's index. */
export const paneHeadingOf = (
  index: VersionIndex,
  ref: string,
): PaneHeading | undefined => {
  const parsed = parsedOf(ref);
  if (parsed === undefined) return undefined;
  const target = locateReference(index, ref);
  return {
    kind: parsed.kind,
    title: titleOf(parsed),
    subtitle: target.ok
      ? subtitleOf(
          parsed,
          target.value.label,
          isContextReference(index, parsed),
        )
      : `Not in this version: ${target.error.reason}`,
    found: target.ok,
  };
};

/** A place that refers to the open target ("Referenced by", D3). */
export interface BacklinkRow {
  /** The place's reference (`walk:first/1`, `walk:second/1/main`, `openspec:design#d1`). */
  readonly place: string;
  readonly kind: TargetKind | 'unknown';
  /** Where, in words: "Step 'First…' · block 1". */
  readonly where: string;
  /** The beginning of the place's text. */
  readonly excerpt: string;
}

const EXCERPT = 72;

/**
 * The places that refer to `ref` or into it, with their labels, in the order of the index. Places are parts of the
 * walkthrough and the OpenSpec change, whose text the skeleton holds: no file is read.
 */
export const backlinkRowsOf = (
  index: VersionIndex,
  ref: string,
): readonly BacklinkRow[] =>
  backlinksOf(index, ref).map((place) => {
    const target = readTarget(index, NO_PARTS, place);
    if (!target.ok)
      return { place, kind: 'unknown', where: place, excerpt: '' };
    const text = target.value.text.replace(/\s+/g, ' ').trim();
    return {
      place,
      kind: target.value.kind,
      where: target.value.label,
      excerpt: text.length > EXCERPT ? `${text.slice(0, EXCERPT - 1)}…` : text,
    };
  });
