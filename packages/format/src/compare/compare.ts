import { diffArrays, structuredPatch } from 'diff';

import type {
  FileSummary,
  VersionIndex,
  VersionSource,
} from '../index/types.js';
import { err, ok, type Result } from '../result.js';
import type { Address, BundleJson } from '../schema/bundle.js';

/** What happened to something between two versions. */
export type ChangeStatus = 'added' | 'removed' | 'unchanged' | 'changed';

/** A hunk of a line diff between two versions' texts (jsdiff's `structuredPatch` hunks). */
export interface TextHunk {
  readonly oldStart: number;
  readonly oldLines: number;
  readonly newStart: number;
  readonly newLines: number;
  /** The lines with their marker: `' '`, `'+'` or `'-'`. */
  readonly lines: readonly string[];
}

/** A touched path compared. */
export interface FileComparison {
  readonly path: string;
  readonly status: ChangeStatus;
  readonly binary: boolean;
  /** The diff of the after-contents (before-contents for deleted files), for changed text files. */
  readonly hunks?: readonly TextHunk[];
}

/** A part of a block diff: blocks equal in both, only in the later, or only in the earlier version. */
export interface BlockChange {
  readonly op: 'equal' | 'added' | 'removed';
  readonly texts: readonly string[];
}

/** A walkthrough step compared, matched by slug. */
export interface StepComparison {
  readonly slug: string;
  readonly heading: string;
  readonly status: ChangeStatus;
  readonly blocks?: readonly BlockChange[];
}

/** An OpenSpec document or requirement compared. */
export interface DocumentComparison {
  /** `openspec:design`, `spec:greeting`, `spec:greeting#greet-by-name`. */
  readonly ref: string;
  readonly status: ChangeStatus;
  readonly hunks?: readonly TextHunk[];
}

/** A version's note and the comments it answered. */
export interface VersionNote {
  readonly version: number;
  readonly versionNote?: string;
  readonly addresses: readonly Address[];
}

/** What changed between two versions of a bundle (add-bundle-format D14). */
export interface Comparison {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  /** Whether `base` changed (a rebase): file comparisons are then "after rebase". */
  readonly baseChanged: boolean;
  readonly files: readonly FileComparison[];
  readonly steps: readonly StepComparison[];
  readonly openspec: readonly DocumentComparison[];
  readonly notes: readonly VersionNote[];
}

/** Why two versions cannot be compared. */
export interface CompareProblem {
  readonly code: 'different-bundles' | 'not-older' | 'invalid-bundle';
  readonly message: string;
}

const lineDiff = (a: string, b: string): readonly TextHunk[] =>
  structuredPatch('a', 'b', a, b, undefined, undefined, {
    context: 3,
  }).hunks.map((h) => ({
    oldStart: h.oldStart,
    oldLines: h.oldLines,
    newStart: h.newStart,
    newLines: h.newLines,
    lines: h.lines,
  }));

const compareTexts = (
  a: string | undefined,
  b: string | undefined,
): { readonly status: ChangeStatus; readonly hunks?: readonly TextHunk[] } => {
  if (a === undefined && b === undefined) return { status: 'unchanged' };
  if (a === undefined) return { status: 'added' };
  if (b === undefined) return { status: 'removed' };
  return a === b
    ? { status: 'unchanged' }
    : { status: 'changed', hunks: lineDiff(a, b) };
};

/** A file's final content (a deleted file's before-content), read from the version's parts. */
const finalContent = (
  source: VersionSource,
  file: FileSummary,
): string | undefined =>
  source.parts(file.path)?.contents?.[
    file.change === 'deleted' ? 'old' : 'new'
  ];

/**
 * Compares the touched files (lean-version-index D5): the status from the summaries, equal hashes are unchanged;
 * only the two contents of a file whose hashes differ are read, one file at a time, and line-diffed.
 */
const compareFiles = (
  a: VersionSource,
  b: VersionSource,
): readonly FileComparison[] => {
  const byPath = (source: VersionIndex): ReadonlyMap<string, FileSummary> => {
    const files = new Map<string, FileSummary>();
    for (const file of source.files)
      if (!files.has(file.path)) files.set(file.path, file);
    return files;
  };
  const filesA = byPath(a);
  const filesB = byPath(b);
  const paths = [...new Set([...filesA.keys(), ...filesB.keys()])].sort();
  return paths.map((path): FileComparison => {
    const fa = filesA.get(path);
    const fb = filesB.get(path);
    const binary = (fa ?? fb)?.binary ?? false;
    if (fa === undefined) return { path, status: 'added', binary };
    if (fb === undefined) return { path, status: 'removed', binary };
    if (fa.hash === undefined || fb.hash === undefined) {
      const same =
        fa.change === fb.change &&
        fa.index === fb.index &&
        fa.newMode === fb.newMode;
      return { path, status: same ? 'unchanged' : 'changed', binary };
    }
    if (fa.hash === fb.hash) return { path, status: 'unchanged', binary };
    const ca = finalContent(a, fa);
    const cb = finalContent(b, fb);
    return ca === undefined || cb === undefined
      ? { path, status: 'changed', binary }
      : { path, binary, ...compareTexts(ca, cb) };
  });
};

const compareSteps = (
  a: VersionIndex,
  b: VersionIndex,
): readonly StepComparison[] => {
  const stepsA = a.walkthrough?.steps ?? [];
  const stepsB = b.walkthrough?.steps ?? [];
  const slugs = [
    ...stepsB.map((s) => s.slug),
    ...stepsA
      .map((s) => s.slug)
      .filter((slug) => !stepsB.some((s) => s.slug === slug)),
  ];
  return slugs.map((slug): StepComparison => {
    const sa = stepsA.find((s) => s.slug === slug);
    const sb = stepsB.find((s) => s.slug === slug);
    const heading = (sb ?? sa)?.heading ?? '';
    if (sa === undefined) return { slug, heading, status: 'added' };
    if (sb === undefined) return { slug, heading, status: 'removed' };
    const textsA = sa.blocks.map((block) => block.raw);
    const textsB = sb.blocks.map((block) => block.raw);
    if (
      sa.heading === sb.heading &&
      textsA.length === textsB.length &&
      textsA.every((t, i) => t === textsB[i])
    )
      return { slug, heading, status: 'unchanged' };
    const blocks = diffArrays(textsA, textsB).map(
      (part): BlockChange => ({
        op: part.added ? 'added' : part.removed ? 'removed' : 'equal',
        texts: part.value,
      }),
    );
    return { slug, heading, status: 'changed', blocks };
  });
};

const openSpecTexts = (index: VersionIndex): ReadonlyMap<string, string> =>
  new Map([
    ...(index.openspec?.documents ?? []).map((doc): [string, string] => [
      `openspec:${doc.name}`,
      doc.source,
    ]),
    ...(index.openspec?.specs ?? []).flatMap((spec): [string, string][] => [
      [`spec:${spec.capability}`, spec.source],
      ...spec.requirements.map((r): [string, string] => [
        `spec:${spec.capability}#${r.slug}`,
        r.text,
      ]),
    ]),
  ]);

const compareOpenSpec = (
  a: VersionIndex,
  b: VersionIndex,
): readonly DocumentComparison[] => {
  const textsA = openSpecTexts(a);
  const textsB = openSpecTexts(b);
  const refs = [...new Set([...textsA.keys(), ...textsB.keys()])];
  return refs.map((ref) => ({
    ref,
    ...compareTexts(textsA.get(ref), textsB.get(ref)),
  }));
};

/**
 * Compares two versions of one bundle, given as their skeletons with the parts of their files (add-bundle-format
 * D14, lean-version-index D5): only the contents of files whose hashes differ are read. `between` are the
 * `bundle.json` of every version after `a` up to `b` (the server has them); without it, only `b`'s note.
 */
export const compareVersions = (
  a: VersionSource,
  b: VersionSource,
  between: readonly BundleJson[] = [],
): Result<Comparison, CompareProblem> => {
  if (a.bundle === undefined || b.bundle === undefined)
    return err({
      code: 'invalid-bundle',
      message: 'both versions need a valid bundle.json',
    });
  if (a.bundle.id !== b.bundle.id)
    return err({
      code: 'different-bundles',
      message: `${a.bundle.id} and ${b.bundle.id} are different bundles`,
    });
  if (a.bundle.version >= b.bundle.version)
    return err({
      code: 'not-older',
      message: `version ${a.bundle.version} is not older than version ${b.bundle.version}`,
    });
  const from = a.bundle.version;
  const to = b.bundle.version;
  const versions = [...between, b.bundle]
    .filter(
      (bundle, i, all) =>
        bundle.version > from &&
        bundle.version <= to &&
        all.findIndex((x) => x.version === bundle.version) === i,
    )
    .sort((x, y) => x.version - y.version);
  return ok({
    id: b.bundle.id,
    from,
    to,
    baseChanged: a.bundle.base !== b.bundle.base,
    files: compareFiles(a, b),
    steps: compareSteps(a, b),
    openspec: compareOpenSpec(a, b),
    notes: versions.map((bundle) => ({
      version: bundle.version,
      ...(bundle.versionNote === undefined
        ? {}
        : { versionNote: bundle.versionNote }),
      addresses: bundle.addresses ?? [],
    })),
  });
};
