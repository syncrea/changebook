import { textOf, type BundleFiles } from '../files.js';
import { sha256Hex } from '../hash.js';
import {
  parseDeltaSpec,
  parseOpenSpecDoc,
  parseTasks,
} from '../openspec/parse.js';
import { flatItems, type ListItem } from '../markdown/items.js';
import type { TableRow } from '../markdown/rows.js';
import { parsePatch, type PatchFile } from '../patch/parse.js';
import {
  classifyLink,
  formatItem,
  formatPart,
  formatReference,
  type LineRange,
  type PartKind,
  type Side,
} from '../references/parse.js';
import { readBundleJson } from '../schema/bundle.js';
import { parseWalkthrough, type Walkthrough } from '../walkthrough/parse.js';
import { partsFromFiles, patchRanges } from './file-parts.js';
import {
  CONTEXT_FOLDER,
  contentLines,
  contentPath,
  contextPath,
  locateReference,
  NO_PARTS,
  readTarget,
  targetsOf,
  type ResolveSource,
} from './resolve.js';
import {
  INDEX_VERSION,
  type FileSummary,
  type IndexedBundle,
  type Location,
  type OpenSpecChange,
  type PatchRange,
  type RefUse,
  type VersionIndex,
  type VersionSource,
} from './types.js';

const OPENSPEC_DOCS = ['proposal', 'design', 'tasks'] as const;
const SPEC_FILE = /^openspec\/specs\/([^/]+)\/spec\.md$/;

const readText = (files: BundleFiles, path: string): string | undefined => {
  const bytes = files.get(path);
  return bytes === undefined ? undefined : textOf(bytes);
};

const readOpenSpec = (files: BundleFiles): OpenSpecChange | undefined => {
  if (![...files.keys()].some((path) => path.startsWith('openspec/')))
    return undefined;
  const documents = OPENSPEC_DOCS.flatMap((name) => {
    const source = readText(files, `openspec/${name}.md`);
    return source === undefined ? [] : [parseOpenSpecDoc(name, source)];
  });
  const specs = [...files.keys()].sort().flatMap((path) => {
    const capability = SPEC_FILE.exec(path)?.[1];
    return capability === undefined
      ? []
      : [parseDeltaSpec(capability, readText(files, path) ?? '')];
  });
  const tasks = parseTasks(readText(files, 'openspec/tasks.md') ?? '');
  return { documents, tasks, specs };
};

/** The runs of consecutive added (new side) or deleted (old side) lines of a file's diff. */
export const changedRuns = (file: PatchFile): readonly LineRange[] => {
  const runs: LineRange[] = [];
  for (const hunk of file.hunks) {
    let run: { side: 'new' | 'old'; first: number; last: number } | undefined;
    for (const line of hunk.lines) {
      const side =
        line.kind === 'add' ? 'new' : line.kind === 'del' ? 'old' : undefined;
      const n = side === 'new' ? line.newLine : line.oldLine;
      if (
        side !== undefined &&
        n !== undefined &&
        run?.side === side &&
        run.last === n - 1
      ) {
        run.last = n;
        continue;
      }
      if (side !== undefined && n !== undefined) {
        if (run !== undefined) runs.push(run);
        run = { side, first: n, last: n };
      } else if (line.kind === 'context' && run !== undefined) {
        runs.push(run);
        run = undefined;
      }
    }
    if (run !== undefined) runs.push(run);
  }
  return runs;
};

const partRefs = (
  ref: string,
  kind: PartKind,
  parts: readonly { readonly n: number }[],
): readonly string[] =>
  parts.map(({ n }) => `${ref}${formatPart({ kind, n })}`);

/** A target's reference followed by the references of all its list items and table rows. */
const withItems = (
  ref: string,
  held: {
    readonly items: readonly ListItem[];
    readonly rows: readonly TableRow[];
  },
): readonly string[] => [
  ref,
  ...flatItems(held.items).map((item) => `${ref}${formatItem(item.path)}`),
  ...partRefs(ref, 'row', held.rows),
];

/** The reference of a diagram's box. */
const nodeRef = (step: string, block: number, node: string): string =>
  formatReference({ kind: 'walk', step, block, node });

const walkTargetRefs = (
  walkthrough: Walkthrough | undefined,
): readonly string[] =>
  (walkthrough?.steps ?? []).flatMap((step) => [
    `walk:${step.slug}`,
    ...step.blocks.flatMap((block) => [
      ...withItems(`walk:${step.slug}/${block.n}`, block),
      ...(block.diagram?.nodes ?? []).map((node) =>
        nodeRef(step.slug, block.n, node.id),
      ),
      ...partRefs(
        `walk:${step.slug}/${block.n}`,
        'message',
        block.diagram?.messages ?? [],
      ),
      ...partRefs(
        `walk:${step.slug}/${block.n}`,
        'note',
        block.diagram?.notes ?? [],
      ),
    ]),
  ]);

const openSpecTargetRefs = (
  openspec: OpenSpecChange | undefined,
): readonly string[] =>
  openspec === undefined
    ? []
    : [
        ...openspec.documents.flatMap((doc) => [
          ...withItems(`openspec:${doc.name}`, doc),
          ...doc.sections.flatMap((s) =>
            withItems(`openspec:${doc.name}#${s.shortAnchor ?? s.slug}`, s),
          ),
        ]),
        ...openspec.tasks.flatMap((task) =>
          withItems(`openspec:tasks#${task.number}`, task),
        ),
        ...openspec.specs.flatMap((spec) => [
          `spec:${spec.capability}`,
          ...spec.requirements.flatMap((r) => [
            ...withItems(`spec:${spec.capability}#${r.slug}`, r),
            ...r.scenarios.flatMap((s) =>
              withItems(`spec:${spec.capability}#${r.slug}/${s.slug}`, s),
            ),
          ]),
        ]),
      ];

interface Made {
  readonly ref: string;
  readonly place: string;
  readonly file: string;
  readonly line: number;
  readonly via: RefUse['via'];
}

const madeRefs = (
  walkthrough: Walkthrough | undefined,
  openspec: OpenSpecChange | undefined,
): readonly Made[] => {
  const made: Made[] = [];
  for (const link of walkthrough?.links ?? [])
    if (classifyLink(link.destination) === 'reference')
      made.push({
        ref: link.destination,
        place: link.place,
        file: 'walkthrough.md',
        line: link.line,
        via: link.image ? 'image' : 'link',
      });
  for (const step of walkthrough?.steps ?? [])
    for (const block of step.blocks)
      for (const click of block.diagram?.clicks ?? [])
        made.push({
          ref: click.ref,
          place: nodeRef(step.slug, block.n, click.node),
          file: 'walkthrough.md',
          line: block.line + 1 + click.offset,
          via: 'click',
        });
  const docLinks = [
    ...(openspec?.documents ?? []).flatMap((d) => d.links),
    ...(openspec?.specs ?? []).flatMap((s) => s.links),
  ];
  for (const link of docLinks)
    if (classifyLink(link.destination) === 'reference')
      made.push({
        ref: link.destination,
        place: link.place,
        file: link.file,
        line: link.line,
        via: link.image ? 'image' : 'link',
      });
  return made;
};

/** The family of a target for back-links: the file for diff and code targets, else the reference up to its first `#` or `/` part. */
const scopeOf = (target: Location): string =>
  target.path !== undefined
    ? `file:${target.path}`
    : (target.ref.split(/[#/~]/)[0] ?? target.ref);

const overlaps = (a: LineRange, b: LineRange): boolean =>
  a.side === b.side && a.first <= b.last && b.first <= a.last;

/** Whether a reference to `inner` also refers to (into) `outer`. */
const refersInto = (outer: Location, inner: Location): boolean => {
  if (outer.ref === inner.ref) return true;
  if (outer.path !== undefined) {
    if (inner.path !== outer.path) return false;
    if (outer.kind === 'file-diff' || outer.kind === 'file') return true;
    if (outer.lines !== undefined)
      return inner.lines !== undefined && overlaps(outer.lines, inner.lines);
    return false;
  }
  return (
    inner.ref.startsWith(`${outer.ref}#`) ||
    inner.ref.startsWith(`${outer.ref}/`) ||
    inner.ref.startsWith(`${outer.ref}~`)
  );
};

const hunkRanges = (
  source: ResolveSource,
  target: Location,
): readonly LineRange[] => {
  if (target.kind !== 'hunk' || target.path === undefined) return [];
  const file = source.files.find((f) => f.path === target.path);
  const n = Number(target.ref.split('#hunk-')[1]);
  const hunk = file?.hunks[n - 1];
  if (hunk === undefined) return [];
  return [
    {
      side: 'new',
      first: hunk.newStart,
      last: hunk.newStart + Math.max(hunk.newLines, 1) - 1,
    },
    {
      side: 'old',
      first: hunk.oldStart,
      last: hunk.oldStart + Math.max(hunk.oldLines, 1) - 1,
    },
  ];
};

interface Use {
  readonly place: string;
  readonly inner: Location;
}

const hits = (
  target: Location,
  inner: Location,
  ranges: readonly LineRange[],
): boolean =>
  ranges.length > 0
    ? inner.ref === target.ref ||
      (inner.lines !== undefined &&
        ranges.some((range) => overlaps(range, inner.lines as LineRange)))
    : refersInto(target, inner);

/** The resolved uses of an index, grouped by the scope of their target. */
const usesByScope = (
  source: ResolveSource,
  refs: readonly RefUse[],
  known: ReadonlyMap<string, Location>,
): ReadonlyMap<string, readonly Use[]> => {
  const groups = new Map<string, Use[]>();
  for (const use of refs) {
    if (use.target === undefined) continue;
    let inner = known.get(use.target);
    if (inner === undefined) {
      const resolved = locateReference(source, use.target);
      if (!resolved.ok) continue;
      inner = resolved.value;
    }
    const scope = scopeOf(inner);
    groups.set(scope, [
      ...(groups.get(scope) ?? []),
      { place: use.place, inner },
    ]);
  }
  return groups;
};

const placesFor = (
  source: ResolveSource,
  target: Location,
  groups: ReadonlyMap<string, readonly Use[]>,
): readonly string[] => {
  const ranges = hunkRanges(source, target);
  const places = new Set<string>();
  for (const use of groups.get(scopeOf(target)) ?? [])
    if (hits(target, use.inner, ranges)) places.add(use.place);
  return [...places];
};

/** The back-links of any reference: the places that refer to its target or into it (a line range overlapping its lines, a block of a step). */
export const backlinksOf = (
  index: ResolveSource & Pick<VersionIndex, 'refs'>,
  ref: string,
): readonly string[] => {
  const target = locateReference(index, ref);
  return target.ok
    ? placesFor(index, target.value, usesByScope(index, index.refs, new Map()))
    : [];
};

/** The paths of the context files (add-plan-phase D4), without the folder, sorted. */
const contextFiles = (files: BundleFiles): readonly string[] =>
  [...files.keys()]
    .filter((path) => path.startsWith(CONTEXT_FOLDER))
    .map((path) => path.slice(CONTEXT_FOLDER.length))
    .sort();

/**
 * A touched file's summary (lean-version-index D1) from its parsed diff, its section of the patch and the
 * bundle's files. Binary files have no line counts and no hash, as their contents are never read as text.
 */
export const summarizeFile = (
  file: PatchFile,
  range: PatchRange,
  files: BundleFiles,
  omitted?: FileSummary['omitted'],
): FileSummary => {
  const content = (side: Side): Uint8Array | undefined =>
    file.binary ? undefined : files.get(contentPath(file, side));
  const count = (side: Side): { readonly [key in Side]?: number } => {
    const bytes = content(side);
    return bytes === undefined
      ? {}
      : { [side]: contentLines(textOf(bytes)).length };
  };
  const final = content(file.change === 'deleted' ? 'old' : 'new');
  return {
    path: file.path,
    ...(file.oldPath === undefined ? {} : { oldPath: file.oldPath }),
    change: file.change,
    binary: file.binary,
    ...(omitted === undefined ? {} : { omitted }),
    // Without a hash, compare tells a change by the blob ids and the mode (D5).
    ...(final !== undefined || file.index === undefined
      ? {}
      : { index: file.index }),
    ...(final !== undefined || file.newMode === undefined
      ? {}
      : { newMode: file.newMode }),
    added: file.additions,
    deleted: file.deletions,
    hunks: file.hunks.map((hunk) => ({
      header: hunk.header,
      oldStart: hunk.oldStart,
      oldLines: hunk.oldLines,
      newStart: hunk.newStart,
      newLines: hunk.newLines,
      rows: hunk.lines.length,
    })),
    runs: changedRuns(file),
    rows: file.hunks.reduce((sum, hunk) => sum + hunk.lines.length, 0),
    lines: { ...count('old'), ...count('new') },
    ...(final === undefined ? {} : { hash: sha256Hex(final) }),
    patch: range,
  };
};

/**
 * Indexes a bundle given as a file map (a folder, an archive, or in a browser): the skeleton of the version
 * (lean-version-index D1) with a summary of every touched file, the targets that are not files, every reference
 * made and what it resolves to, and the back-links (add-bundle-format D10); and the parts of every file, read
 * from the map, for reading the text of file targets. It never throws on a broken bundle: what cannot be read is
 * left out, and the checks say why.
 */
export const indexBundle = (files: BundleFiles): IndexedBundle => {
  const bundleJson = readText(files, 'bundle.json');
  const bundle =
    bundleJson === undefined ? undefined : readBundleJson(bundleJson);
  const patchBytes = files.get('changes.patch') ?? new Uint8Array();
  const patch = parsePatch(textOf(patchBytes)).files;
  const ranges = patchRanges(patchBytes, patch);
  const walkthroughText = readText(files, 'walkthrough.md');
  const walkthrough =
    walkthroughText === undefined
      ? undefined
      : parseWalkthrough(walkthroughText);
  const openspec = readOpenSpec(files);
  const context = contextFiles(files);
  const entries = bundle?.ok === true ? bundle.value.files : [];
  const source: ResolveSource = {
    ...(bundle?.ok === true ? { bundle: bundle.value } : {}),
    ...(walkthrough === undefined ? {} : { walkthrough }),
    ...(openspec === undefined ? {} : { openspec }),
    files: patch.map((file, i) =>
      summarizeFile(
        file,
        ranges[i] as PatchRange,
        files,
        entries.find((entry) => entry.path === file.path)?.omitted,
      ),
    ),
    context,
    contextFiles: context.map((path) => ({
      path,
      lines: contentLines(readText(files, contextPath(path)) ?? '').length,
    })),
    assets: [...files.keys()]
      .filter((p) => p.startsWith('assets/'))
      .map((p) => p.slice('assets/'.length))
      .sort(),
  };
  const targets = [
    'bundle',
    ...openSpecTargetRefs(openspec),
    ...walkTargetRefs(walkthrough),
    ...source.assets.map((path) => formatReference({ kind: 'asset', path })),
  ].flatMap((ref) => {
    const resolved = readTarget(source, NO_PARTS, ref);
    return resolved.ok ? [resolved.value] : [];
  });
  const resolvedByRef = new Map<string, Location>(
    targetsOf({ ...source, targets }).map((t) => [t.ref, t]),
  );
  const refs = madeRefs(walkthrough, openspec).map((made): RefUse => {
    const resolved = locateReference(source, made.ref);
    if (!resolved.ok)
      return {
        ...made,
        reason: resolved.error.reason,
        ...(resolved.error.suggestions === undefined
          ? {}
          : { suggestions: resolved.error.suggestions }),
      };
    resolvedByRef.set(resolved.value.ref, resolved.value);
    return { ...made, target: resolved.value.ref };
  });
  const groups = usesByScope(source, refs, resolvedByRef);
  const backlinks: Record<string, readonly string[]> = {};
  for (const target of resolvedByRef.values()) {
    const places = placesFor(source, target, groups);
    if (places.length > 0) backlinks[target.ref] = places;
  }
  return {
    index: { indexVersion: INDEX_VERSION, ...source, targets, refs, backlinks },
    parts: partsFromFiles(files, patch),
  };
};

/** A version's skeleton with its parts, as reading text, placing and comparing take them. */
export const versionSource = (indexed: IndexedBundle): VersionSource => ({
  ...indexed.index,
  parts: indexed.parts,
});
