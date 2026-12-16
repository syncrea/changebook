import {
  findTouchedFile,
  parseTarget,
  type FileSummary,
  type LineRange,
  type VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { DiffMark } from '../../shared/diff/diff-rows';

/** Files with more diff lines than this start collapsed (add-web D6). */
export const LARGE_DIFF = 1000;
/** Files after this many start collapsed (lean-version-index D6). */
export const OPEN_FILES = 50;

/** Whether a file starts collapsed: a large diff (by its summary's rows), or past the fiftieth file. */
export const startsCollapsed = (
  file: Pick<FileSummary, 'rows'>,
  position: number,
): boolean => position >= OPEN_FILES || file.rows > LARGE_DIFF;

/** The measured heights of a diff body's parts (lean-version-index D8, Chromium). */
export const ROW_HEIGHTS = {
  /** A row of one visual line at desktop width, in unified, split and whole file alike. */
  row: 20,
  /** A split row, estimated: ordinary code wraps often in a split side of about 53 characters. */
  splitRow: 30,
  /** A phone row, estimated: a visual line is 17.4 px and holds about 40 characters, so most rows take two. */
  phoneRow: 35,
  /** A hunk header (and a gap, "Show N hidden lines"). */
  separator: 25.4,
  /** A hunk header wraps on phones; a gap does not. */
  phoneHunk: 42.8,
} as const;

/** The gaps a file's unified diff shows between, before and after its hunks (`unifiedRows`), from its summary. */
export const gapsOf = (file: FileSummary): number => {
  let gaps = 0;
  let newEnd = 0;
  for (const hunk of file.hunks) {
    const begin = hunk.newLines === 0 ? hunk.newStart + 1 : hunk.newStart;
    if (begin - newEnd - 1 > 0) gaps++;
    newEnd =
      hunk.newLines === 0 ? hunk.newStart : hunk.newStart + hunk.newLines - 1;
  }
  const total = file.lines.new;
  if (file.change !== 'deleted' && total !== undefined && total > newEnd)
    gaps++;
  return gaps;
};

/**
 * The estimated height in px of a file's body before it renders (lean-version-index D6): its placeholder, and the
 * `contain-intrinsic-size` the browser keeps until it has laid the body out once. A diff is its rows plus its hunk
 * headers and gaps; a whole file is its lines.
 */
export const estimatedHeight = (
  file: FileSummary,
  view: 'patch' | 'code',
  mode: 'unified' | 'split',
  phone: boolean,
): number => {
  const row = phone
    ? ROW_HEIGHTS.phoneRow
    : mode === 'split' && view === 'patch'
      ? ROW_HEIGHTS.splitRow
      : ROW_HEIGHTS.row;
  if (view === 'code') {
    const lines =
      file.change === 'deleted' ? file.lines.old : (file.lines.new ?? 0);
    return Math.round((lines ?? 0) * row);
  }
  const hunk = phone ? ROW_HEIGHTS.phoneHunk : ROW_HEIGHTS.separator;
  return Math.round(
    file.rows * row +
      file.hunks.length * hunk +
      gapsOf(file) * ROW_HEIGHTS.separator,
  );
};

/**
 * The open threads (drafts included) on each touched file, on its diff, its lines or its whole content, and on each
 * context file (add-plan-phase D6) by its path.
 */
export const openThreadsByFile = (
  index: VersionIndex,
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
    const file = findTouchedFile(index, parsed.value.path);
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
  index: VersionIndex,
  at: string | null,
): ChangesPlace | null => {
  if (at === null) return null;
  const parsed = parseTarget(at);
  if (!parsed.ok) return null;
  const ref = parsed.value;
  if (ref.kind !== 'patch' && ref.kind !== 'code') return null;
  const file = findTouchedFile(index, ref.path);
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

/** The `?step=` of the files no step refers to ("Not in the story"). */
export const NOT_IN_STORY = 'none';

/** A step's files in the Changes tab's step filter. */
export interface StepFiles {
  /** The step's slug: its `?step=`. */
  readonly slug: string;
  /** `Intro`, or its number and heading: `1 · First the greeting takes a name`. */
  readonly label: string;
  /** The touched files the step refers to, by their path after the change, in the order of the patch. */
  readonly files: readonly string[];
  /** The context files the step refers to, in the order of the index. */
  readonly context: readonly string[];
}

/** The Changes tab's step filter: the steps that refer to files, and the touched files no step refers to. */
export interface StoryFiles {
  readonly steps: readonly StepFiles[];
  /** The touched files no step refers to ("Not in the story"), in the order of the patch. */
  readonly untold: readonly string[];
}

/** The step a reference is made in, when it is made in the walkthrough (`walk:<step>/<block>[/<node>]`). */
const stepOfPlace = (place: string): string | undefined => {
  const parsed = parseTarget(place);
  return parsed.ok && parsed.value.kind === 'walk'
    ? parsed.value.step
    : undefined;
};

/**
 * Which files each walkthrough step refers to (the Changes tab's step filter): every reference made in a step (a
 * text link, an image or a diagram click) whose target resolves to a `patch:` or `code:` reference of a touched file
 * or a context file. Links between steps are not followed; references from OpenSpec documents and unresolved ones
 * do not count. Steps that refer to no file are left out; `untold` lists the touched files no step refers to.
 */
export const filesByStep = (index: VersionIndex): StoryFiles => {
  const touched = new Map<string, Set<string>>();
  const context = new Map<string, Set<string>>();
  for (const use of index.refs) {
    if (use.target === undefined) continue;
    const step = stepOfPlace(use.place);
    if (step === undefined) continue;
    const parsed = parseTarget(use.target);
    if (
      !parsed.ok ||
      (parsed.value.kind !== 'patch' && parsed.value.kind !== 'code')
    )
      continue;
    const path = parsed.value.path;
    const file = findTouchedFile(index, path);
    const into =
      file !== undefined
        ? touched
        : parsed.value.kind === 'code' && index.context.includes(path)
          ? context
          : undefined;
    if (into === undefined) continue;
    const paths = into.get(step) ?? new Set<string>();
    paths.add(file?.path ?? path);
    into.set(step, paths);
  }
  const told = new Set([...touched.values()].flatMap((paths) => [...paths]));
  const steps = (index.walkthrough?.steps ?? []).flatMap((step, n) => {
    const files = touched.get(step.slug);
    const contextFiles = context.get(step.slug);
    if (files === undefined && contextFiles === undefined) return [];
    return [
      {
        slug: step.slug,
        label: step.heading === '' ? 'Intro' : `${n} · ${step.heading}`,
        files: index.files
          .map((f) => f.path)
          .filter((path) => files?.has(path) === true),
        context: index.context.filter(
          (path) => contextFiles?.has(path) === true,
        ),
      },
    ];
  });
  return {
    steps,
    untold: index.files.map((f) => f.path).filter((path) => !told.has(path)),
  };
};

/** The files a `?step=` shows, or null for all of them (no `?step=`, or one this version does not have). */
export const stepFilter = (
  story: StoryFiles,
  step: string | null,
): Pick<StepFiles, 'files' | 'context'> | null => {
  if (step === null || story.steps.length === 0) return null;
  if (step === NOT_IN_STORY) return { files: story.untold, context: [] };
  return story.steps.find((s) => s.slug === step) ?? null;
};
