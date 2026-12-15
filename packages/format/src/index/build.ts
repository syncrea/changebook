import { textOf, type BundleFiles } from '../files.js';
import {
  parseDeltaSpec,
  parseOpenSpecDoc,
  parseTasks,
} from '../openspec/parse.js';
import { flatItems, type ListItem } from '../markdown/items.js';
import { parsePatch, type PatchFile } from '../patch/parse.js';
import {
  classifyLink,
  formatItem,
  formatReference,
  type LineRange,
} from '../references/parse.js';
import { readBundleJson } from '../schema/bundle.js';
import { parseWalkthrough, type Walkthrough } from '../walkthrough/parse.js';
import {
  CONTEXT_FOLDER,
  contentPath,
  resolveReference,
  type ResolveSource,
} from './resolve.js';
import {
  INDEX_VERSION,
  type BundleIndex,
  type OpenSpecChange,
  type RefUse,
  type Target,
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

const fileTargetRefs = (
  file: PatchFile,
  source: ResolveSource,
): readonly string[] => [
  formatReference({ kind: 'patch', path: file.path }),
  ...file.hunks.map((hunk) =>
    formatReference({ kind: 'patch', path: file.path, hunk: hunk.n }),
  ),
  ...changedRuns(file).map((lines) =>
    formatReference({ kind: 'patch', path: file.path, lines }),
  ),
  ...(source.contents[contentPath(file, 'new')] === undefined
    ? []
    : [formatReference({ kind: 'code', path: file.path })]),
];

/** A target's reference followed by the references of all its list items. */
const withItems = (
  ref: string,
  items: readonly ListItem[],
): readonly string[] => [
  ref,
  ...flatItems(items).map((item) => `${ref}${formatItem(item.path)}`),
];

const walkTargetRefs = (
  walkthrough: Walkthrough | undefined,
): readonly string[] =>
  (walkthrough?.steps ?? []).flatMap((step) => [
    `walk:${step.slug}`,
    ...step.blocks.flatMap((block) => [
      ...withItems(`walk:${step.slug}/${block.n}`, block.items),
      ...(block.diagram?.nodes ?? []).map(
        (node) => `walk:${step.slug}/${block.n}/${node.id}`,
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
          ...withItems(`openspec:${doc.name}`, doc.items),
          ...doc.sections.flatMap((s) =>
            withItems(
              `openspec:${doc.name}#${s.shortAnchor ?? s.slug}`,
              s.items,
            ),
          ),
        ]),
        ...openspec.tasks.flatMap((task) =>
          withItems(`openspec:tasks#${task.number}`, task.items),
        ),
        ...openspec.specs.flatMap((spec) => [
          `spec:${spec.capability}`,
          ...spec.requirements.flatMap((r) => [
            ...withItems(`spec:${spec.capability}#${r.slug}`, r.items),
            ...r.scenarios.flatMap((s) =>
              withItems(`spec:${spec.capability}#${r.slug}/${s.slug}`, s.items),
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
          place: `walk:${step.slug}/${block.n}/${click.node}`,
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
const scopeOf = (target: Target): string =>
  target.path !== undefined
    ? `file:${target.path}`
    : (target.ref.split(/[#/~]/)[0] ?? target.ref);

const overlaps = (a: LineRange, b: LineRange): boolean =>
  a.side === b.side && a.first <= b.last && b.first <= a.last;

/** Whether a reference to `inner` also refers to (into) `outer`. */
const refersInto = (outer: Target, inner: Target): boolean => {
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
  target: Target,
): readonly LineRange[] => {
  if (target.kind !== 'hunk' || target.path === undefined) return [];
  const file = source.patch.find((f) => f.path === target.path);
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
  readonly inner: Target;
}

const hits = (
  target: Target,
  inner: Target,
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
  known: ReadonlyMap<string, Target>,
): ReadonlyMap<string, readonly Use[]> => {
  const groups = new Map<string, Use[]>();
  for (const use of refs) {
    if (use.target === undefined) continue;
    let inner = known.get(use.target);
    if (inner === undefined) {
      const resolved = resolveReference(source, use.target);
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
  target: Target,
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
  index: BundleIndex,
  ref: string,
): readonly string[] => {
  const target = resolveReference(index, ref);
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

const collectContents = (
  files: BundleFiles,
  patch: readonly PatchFile[],
  context: readonly string[],
): Record<string, string> => {
  const contents: Record<string, string> = {};
  for (const path of context) {
    const text = readText(files, `${CONTEXT_FOLDER}${path}`);
    if (text !== undefined) contents[`${CONTEXT_FOLDER}${path}`] = text;
  }
  for (const file of patch) {
    if (file.binary) continue;
    for (const side of ['old', 'new'] as const) {
      const path = contentPath(file, side);
      const text = readText(files, path);
      if (text !== undefined) contents[path] = text;
    }
  }
  return contents;
};

/**
 * Indexes a bundle given as a file map (a folder, an archive, or in a browser): every target, every reference
 * made and what it resolves to, and the back-links (add-bundle-format D10). It never throws on a broken bundle:
 * what cannot be read is left out, and the checks say why.
 */
export const indexBundle = (files: BundleFiles): BundleIndex => {
  const bundleJson = readText(files, 'bundle.json');
  const bundle =
    bundleJson === undefined ? undefined : readBundleJson(bundleJson);
  const patch = parsePatch(readText(files, 'changes.patch') ?? '').files;
  const walkthroughText = readText(files, 'walkthrough.md');
  const walkthrough =
    walkthroughText === undefined
      ? undefined
      : parseWalkthrough(walkthroughText);
  const openspec = readOpenSpec(files);
  const context = contextFiles(files);
  const source: ResolveSource = {
    ...(bundle?.ok === true ? { bundle: bundle.value } : {}),
    patch,
    ...(walkthrough === undefined ? {} : { walkthrough }),
    ...(openspec === undefined ? {} : { openspec }),
    contents: collectContents(files, patch, context),
    context,
    assets: [...files.keys()]
      .filter((p) => p.startsWith('assets/'))
      .map((p) => p.slice('assets/'.length))
      .sort(),
  };
  const targetRefs = [
    'bundle',
    ...patch.flatMap((file) => fileTargetRefs(file, source)),
    ...context
      .filter((path) => !patch.some((file) => file.path === path))
      .map((path) => formatReference({ kind: 'code', path })),
    ...openSpecTargetRefs(openspec),
    ...walkTargetRefs(walkthrough),
    ...source.assets.map((path) => formatReference({ kind: 'asset', path })),
  ];
  const targets = targetRefs.flatMap((ref) => {
    const resolved = resolveReference(source, ref);
    return resolved.ok ? [resolved.value] : [];
  });
  const resolvedByRef = new Map<string, Target>(targets.map((t) => [t.ref, t]));
  const refs = madeRefs(walkthrough, openspec).map((made): RefUse => {
    const resolved = resolveReference(source, made.ref);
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
  return { indexVersion: INDEX_VERSION, ...source, targets, refs, backlinks };
};
