import type { FileSummary, VersionIndex } from '../index/types.js';
import { parseReference } from '../references/parse.js';
import type { Step } from '../walkthrough/parse.js';

/**
 * What a reader who knows an earlier version finds in a step: a step that was not there (`new`), other words or
 * pictures (`changed`), the same words about code that changed (`code`), or nothing to look at again (`same`).
 */
export type StepNews = 'new' | 'changed' | 'code' | 'same';

/** The steps of a version against an earlier one. */
export interface StepsSince {
  /** By slug, for every step of the later version, the intro included. */
  readonly steps: ReadonlyMap<string, StepNews>;
  /** The headings of the earlier version's steps that are gone. */
  readonly removed: readonly string[];
}

/** The line numbers in `patch:` and `code:` references: they shift when code above them grows. */
const REFERENCE_LINES = /((?:patch|code):[^\s#)"]+)#(old-)?L\d+(?:-L\d+)?/g;

/** A step's Markdown without the line numbers of its references. */
const wordsOf = (step: Step): string =>
  [step.heading, ...step.blocks.map((block) => block.raw.trim())]
    .join('\n\n')
    .replace(REFERENCE_LINES, '$1#$2L');

/** The files a step points at, in its links and its diagrams' boxes. */
const filesOf = (step: Step, index: VersionIndex): readonly string[] =>
  [
    ...(index.walkthrough?.links ?? [])
      .filter((link) => link.place.startsWith(`walk:${step.slug}/`))
      .map((link) => link.destination),
    ...step.blocks.flatMap((block) =>
      (block.diagram?.clicks ?? []).map((click) => click.ref),
    ),
  ].flatMap((destination) => {
    const ref = parseReference(destination);
    return ref.ok && (ref.value.kind === 'patch' || ref.value.kind === 'code')
      ? [ref.value.path]
      : [];
  });

const fileAt = (index: VersionIndex, path: string): FileSummary | undefined =>
  index.files.find((file) => file.path === path) ??
  index.files.find((file) => file.oldPath === path);

/** Whether a file has the same final content in both versions; one neither touches (a context file) counts as such. */
const sameFile = (
  a: FileSummary | undefined,
  b: FileSummary | undefined,
): boolean => {
  if (a === undefined || b === undefined) return a === b;
  return a.hash === undefined || b.hash === undefined
    ? a.change === b.change && a.index === b.index && a.newMode === b.newMode
    : a.hash === b.hash;
};

/**
 * What is new in each step of `b` since the earlier version `a`, from the two skeleton indexes alone: steps are
 * matched by slug; shifted line numbers in references are not a change; a step with the same words is `code` when a
 * file it points at has other content.
 */
export const stepsSince = (a: VersionIndex, b: VersionIndex): StepsSince => {
  const before = new Map(
    (a.walkthrough?.steps ?? []).map((step) => [step.slug, step]),
  );
  const after = b.walkthrough?.steps ?? [];
  const newsOf = (step: Step): StepNews => {
    const old = before.get(step.slug);
    if (old === undefined) return 'new';
    if (wordsOf(old) !== wordsOf(step)) return 'changed';
    return filesOf(step, b).every((path) =>
      sameFile(fileAt(a, path), fileAt(b, path)),
    )
      ? 'same'
      : 'code';
  };
  const slugs = new Set(after.map((step) => step.slug));
  return {
    steps: new Map(after.map((step) => [step.slug, newsOf(step)])),
    removed: [...before.values()]
      .filter((step) => !slugs.has(step.slug))
      .map((step) => step.heading),
  };
};
