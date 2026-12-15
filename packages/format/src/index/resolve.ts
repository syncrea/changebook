import {
  itemAt,
  itemNumber,
  type ListItem,
  type Option,
} from '../markdown/items.js';
import type { PatchFile } from '../patch/parse.js';
import {
  formatReference,
  parseTarget,
  type LineRange,
  type Reference,
  type Side,
} from '../references/parse.js';
import { err, ok, type Result } from '../result.js';
import type { BundleIndex, Target } from './types.js';

/** Why a reference does not resolve. */
export interface Unresolved {
  readonly code: 'bad-reference' | 'unresolved-reference';
  readonly reason: string;
  readonly suggestions?: readonly string[];
}

/** The index data resolution needs (a whole {@link BundleIndex} will do). */
export type ResolveSource = Pick<
  BundleIndex,
  | 'bundle'
  | 'patch'
  | 'walkthrough'
  | 'openspec'
  | 'contents'
  | 'context'
  | 'assets'
>;

const unresolved = (
  reason: string,
  suggestions?: readonly string[],
): Result<never, Unresolved> =>
  err({
    code: 'unresolved-reference',
    reason,
    ...(suggestions === undefined || suggestions.length === 0
      ? {}
      : { suggestions }),
  });

const distance = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j] ?? 0;
      row[j] = Math.min(
        current + 1,
        (row[j - 1] ?? 0) + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }
  return row[b.length] ?? 0;
};

/** The (up to three) names closest to a wanted one. */
export const closest = (
  wanted: string,
  names: readonly string[],
): readonly string[] =>
  [...names]
    .sort(
      (a, b) => distance(wanted, a) - distance(wanted, b) || a.localeCompare(b),
    )
    .slice(0, 3);

const withOptions = (
  options: readonly Option[] | undefined,
): { readonly options?: readonly Option[] } =>
  options === undefined ? {} : { options };

const span = (first: number, last: number): string =>
  first === last ? `${first}` : `${first}–${last}`;

const linesLabel = (
  lines: LineRange,
  path: string,
  what: 'diff' | 'file',
): string => {
  const noun = lines.first === lines.last ? 'Line' : 'Lines';
  const side =
    lines.side === 'old'
      ? what === 'diff'
        ? ' (old side)'
        : ' (before the change)'
      : '';
  return `${noun} ${span(lines.first, lines.last)} of ${path}${side}`;
};

const MARK = { context: ' ', add: '+', del: '-' } as const;

/** The text of a diff's lines with their markers. */
export const diffText = (file: PatchFile, hunks = file.hunks): string =>
  hunks
    .flatMap((hunk) => [
      hunk.header,
      ...hunk.lines.map((l) => `${MARK[l.kind]}${l.text}`),
    ])
    .join('\n');

/** The touched file a path names: its path after the change, else its old path. */
export const findPatchFile = (
  source: ResolveSource,
  path: string,
): PatchFile | undefined =>
  source.patch.find((f) => f.path === path) ??
  source.patch.find((f) => f.oldPath === path);

/** The lines of one side of a file's diff, by number. */
export const diffSide = (
  file: PatchFile,
  side: Side,
): ReadonlyMap<number, string> => {
  const lines = new Map<number, string>();
  for (const hunk of file.hunks)
    for (const line of hunk.lines) {
      const n = side === 'new' ? line.newLine : line.oldLine;
      if (n !== undefined) lines.set(n, line.text);
    }
  return lines;
};

/** The bundle path of a touched file's content on one side, e.g. `files/after/src/a.ts`. */
export const contentPath = (file: PatchFile, side: Side): string =>
  side === 'new'
    ? `files/after/${file.path}`
    : `files/before/${file.oldPath ?? file.path}`;

/** The folder of the files the story refers to that the patch does not touch (add-plan-phase D4). */
export const CONTEXT_FOLDER = 'files/context/';

/** The bundle path of a context file, e.g. `files/context/src/a.ts`. */
export const contextPath = (path: string): string => `${CONTEXT_FOLDER}${path}`;

const contentLines = (text: string): readonly string[] => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

const pickLines = (
  lines: LineRange,
  get: (n: number) => string | undefined,
): readonly string[] | undefined => {
  const picked: string[] = [];
  for (let n = lines.first; n <= lines.last; n++) {
    const line = get(n);
    if (line === undefined) return undefined;
    picked.push(line);
  }
  return picked;
};

const resolvePatch = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'patch' }>,
): Result<Target, Unresolved> => {
  const file = findPatchFile(source, ref.path);
  if (file === undefined)
    return unresolved(
      `${ref.path} is not in the patch`,
      closest(
        ref.path,
        source.patch.map((f) => f.path),
      ),
    );
  const base = { path: file.path };
  if (ref.hunk !== undefined) {
    const hunk = file.hunks[ref.hunk - 1];
    if (hunk === undefined)
      return unresolved(
        `${file.path} has ${file.hunks.length} hunk(s) in the diff`,
      );
    return ok({
      ...base,
      ref: formatReference({ ...ref, path: file.path }),
      kind: 'hunk',
      label: `${hunk.header} in ${file.path}`,
      text: diffText(file, [hunk]),
    });
  }
  if (ref.lines !== undefined) {
    const side = diffSide(file, ref.lines.side);
    const picked = pickLines(ref.lines, (n) => side.get(n));
    if (picked === undefined) {
      const code = formatReference({
        kind: 'code',
        path: file.path,
        lines: ref.lines,
      });
      return unresolved(
        `lines ${span(ref.lines.first, ref.lines.last)} are not in the diff; use ${code}`,
      );
    }
    return ok({
      ...base,
      ref: formatReference({
        kind: 'patch',
        path: file.path,
        lines: ref.lines,
      }),
      kind: 'diff-lines',
      label: linesLabel(ref.lines, file.path, 'diff'),
      text: picked.join('\n'),
      lines: ref.lines,
    });
  }
  return ok({
    ...base,
    ref: formatReference({ kind: 'patch', path: file.path }),
    kind: 'file-diff',
    label: `Diff of ${file.path} (${file.change}, +${file.additions} −${file.deletions})`,
    text: diffText(file),
  });
};

/** A `code:` reference into a file's content; a context file's is the same on both sides, canonical on the new (D4). */
const resolveContent = (
  path: string,
  content: string,
  wanted: LineRange | undefined,
  unchanged: boolean,
): Result<Target, Unresolved> => {
  const suffix = unchanged ? ' (unchanged)' : '';
  if (wanted === undefined)
    return ok({
      ref: formatReference({ kind: 'code', path }),
      kind: 'file',
      label: `${path}${suffix}`,
      text: content,
      path,
    });
  const lines: LineRange = unchanged ? { ...wanted, side: 'new' } : wanted;
  const all = contentLines(content);
  const picked = pickLines(lines, (n) => all[n - 1]);
  if (picked === undefined)
    return unresolved(
      `${path} has ${all.length} lines${unchanged ? '' : ' on that side'}`,
    );
  return ok({
    ref: formatReference({ kind: 'code', path, lines }),
    kind: 'file-lines',
    label: `${linesLabel(lines, path, 'file')}${suffix}`,
    text: picked.join('\n'),
    path,
    lines,
  });
};

const resolveCode = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'code' }>,
): Result<Target, Unresolved> => {
  const side: Side = ref.lines?.side ?? 'new';
  const file =
    side === 'new'
      ? source.patch.find((f) => f.path === ref.path)
      : findPatchFile(source, ref.path);
  if (file === undefined) {
    const context = source.context.includes(ref.path)
      ? source.contents[contextPath(ref.path)]
      : undefined;
    if (context !== undefined)
      return resolveContent(ref.path, context, ref.lines, true);
    return unresolved(
      `${ref.path} is not a touched file and not bundled for context (${contextPath(ref.path)})`,
      closest(ref.path, [
        ...source.patch.map((f) => f.path),
        ...source.context,
      ]),
    );
  }
  const content = source.contents[contentPath(file, side)];
  return content === undefined
    ? unresolved(
        `the bundle holds no ${side === 'new' ? 'after' : 'before'}-content of ${file.path}`,
      )
    : resolveContent(file.path, content, ref.lines, false);
};

const resolveSpec = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'spec' }>,
): Result<Target, Unresolved> => {
  const specs = source.openspec?.specs ?? [];
  const spec = specs.find((s) => s.capability === ref.capability);
  if (spec === undefined)
    return unresolved(
      `no delta spec ${ref.capability}`,
      closest(
        ref.capability,
        specs.map((s) => s.capability),
      ),
    );
  if (ref.requirement === undefined)
    return ok({
      ref: formatReference(ref),
      kind: 'spec',
      label: `Spec '${spec.capability}'`,
      text: spec.requirements.map((r) => r.text).join('\n\n'),
    });
  const requirement = spec.requirements.find((r) => r.slug === ref.requirement);
  if (requirement === undefined)
    return unresolved(
      `no requirement ${ref.requirement} in spec ${spec.capability}`,
      closest(
        ref.requirement,
        spec.requirements.map((r) => r.slug),
      ),
    );
  if (ref.scenario === undefined)
    return ok({
      ref: formatReference(ref),
      kind: 'requirement',
      label: `Requirement '${requirement.name}'`,
      text: requirement.text,
      ...withOptions(requirement.options),
    });
  const scenario = requirement.scenarios.find((s) => s.slug === ref.scenario);
  if (scenario === undefined)
    return unresolved(
      `no scenario ${ref.scenario} in requirement ${requirement.slug}`,
      closest(
        ref.scenario,
        requirement.scenarios.map((s) => s.slug),
      ),
    );
  return ok({
    ref: formatReference(ref),
    kind: 'scenario',
    label: `Scenario '${scenario.name}'`,
    text: scenario.text,
  });
};

const resolveOpenSpec = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'openspec' }>,
): Result<Target, Unresolved> => {
  const doc = source.openspec?.documents.find((d) => d.name === ref.document);
  if (doc === undefined)
    return unresolved(`the bundle has no openspec/${ref.document}.md`);
  if (ref.anchor === undefined)
    return ok({
      ref: formatReference(ref),
      kind: 'document',
      label: `The ${ref.document}`,
      text: doc.source,
      ...withOptions(doc.options),
    });
  if (ref.document === 'tasks' && /^[0-9.]+$/.test(ref.anchor)) {
    const task = source.openspec?.tasks.find((t) => t.number === ref.anchor);
    if (task === undefined)
      return unresolved(
        `no task ${ref.anchor}`,
        closest(ref.anchor, source.openspec?.tasks.map((t) => t.number) ?? []),
      );
    return ok({
      ref: formatReference(ref),
      kind: 'task',
      label: `Task ${task.number}`,
      text: task.text,
      ...withOptions(task.options),
    });
  }
  const section =
    doc.sections.find((s) => s.shortAnchor === ref.anchor) ??
    doc.sections.find((s) => s.slug === ref.anchor);
  if (section === undefined)
    return unresolved(
      `no heading ${ref.anchor} in the ${ref.document}`,
      closest(
        ref.anchor,
        doc.sections.map((s) => s.shortAnchor ?? s.slug),
      ),
    );
  return ok({
    ref: formatReference({
      ...ref,
      anchor: section.shortAnchor ?? section.slug,
    }),
    kind: 'section',
    label: section.heading,
    text: section.text,
    ...withOptions(section.options),
  });
};

const resolveWalk = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'walk' }>,
): Result<Target, Unresolved> => {
  const steps = source.walkthrough?.steps ?? [];
  const step = steps.find((s) => s.slug === ref.step);
  if (step === undefined)
    return unresolved(
      `no step ${ref.step}`,
      closest(
        ref.step,
        steps.map((s) => s.slug),
      ),
    );
  const stepLabel = step.heading === '' ? 'the intro' : `'${step.heading}'`;
  if (ref.block === undefined)
    return ok({
      ref: formatReference(ref),
      kind: 'step',
      label: step.heading === '' ? 'Intro' : `Step '${step.heading}'`,
      text: step.blocks.map((b) => b.text).join('\n\n'),
    });
  const block = step.blocks[ref.block - 1];
  if (block === undefined)
    return unresolved(`step ${step.slug} has ${step.blocks.length} block(s)`);
  if (ref.node === undefined)
    return ok({
      ref: formatReference(ref),
      kind: 'block',
      label: `${block.kind === 'diagram' ? 'Diagram' : 'Block'} ${block.n} of ${stepLabel}`,
      text: block.text,
      ...withOptions(block.options),
    });
  if (block.diagram === undefined)
    return unresolved(`block ${block.n} of step ${step.slug} is not a diagram`);
  const node = block.diagram.nodes.find((n) => n.id === ref.node);
  if (node === undefined)
    return unresolved(
      `no node ${ref.node} in that diagram`,
      closest(
        ref.node,
        block.diagram.nodes.map((n) => n.id),
      ),
    );
  return ok({
    ref: formatReference(ref),
    kind: 'node',
    label: `Node '${node.label}'`,
    text: node.label,
  });
};

type ItemParent = Extract<Reference, { kind: 'walk' | 'spec' | 'openspec' }>;

/** The items of a resolved target that can hold items, how to name it in a label and in a reason. */
interface ItemHolder {
  readonly items: readonly ListItem[];
  /** `Item 3 of <of>`. */
  readonly of: string;
  /** `<where> has 4 items`. */
  readonly where: string;
  /** `Item` or, for a scenario's lines, `Step`. */
  readonly noun: string;
}

const walkHolder = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'walk' }>,
): ItemHolder | undefined => {
  const step = source.walkthrough?.steps.find((s) => s.slug === ref.step);
  const block =
    ref.block === undefined ? undefined : step?.blocks[ref.block - 1];
  if (step === undefined || block === undefined || ref.node !== undefined)
    return undefined;
  const stepLabel = step.heading === '' ? 'the intro' : `'${step.heading}'`;
  return {
    items: block.items,
    of: `block ${block.n} of ${stepLabel}`,
    where: `block ${block.n} of step ${step.slug}`,
    noun: 'Item',
  };
};

const specHolder = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'spec' }>,
): ItemHolder | undefined => {
  const requirement = source.openspec?.specs
    .find((s) => s.capability === ref.capability)
    ?.requirements.find((r) => r.slug === ref.requirement);
  if (requirement === undefined) return undefined;
  if (ref.scenario === undefined)
    return {
      items: requirement.items,
      of: `requirement '${requirement.name}'`,
      where: `requirement '${requirement.name}'`,
      noun: 'Item',
    };
  const scenario = requirement.scenarios.find((s) => s.slug === ref.scenario);
  return scenario === undefined
    ? undefined
    : {
        items: scenario.items,
        of: `scenario '${scenario.name}'`,
        where: `scenario '${scenario.name}'`,
        noun: 'Step',
      };
};

const openSpecHolder = (
  source: ResolveSource,
  ref: Extract<Reference, { kind: 'openspec' }>,
  target: Target,
): ItemHolder | undefined => {
  const doc = source.openspec?.documents.find((d) => d.name === ref.document);
  if (doc === undefined) return undefined;
  if (target.kind === 'document')
    return {
      items: doc.items,
      of: `the ${doc.name}`,
      where: `the ${doc.name} before its first heading`,
      noun: 'Item',
    };
  const held =
    target.kind === 'task'
      ? source.openspec?.tasks.find((t) => t.number === ref.anchor)
      : (doc.sections.find((s) => s.shortAnchor === ref.anchor) ??
        doc.sections.find((s) => s.slug === ref.anchor));
  if (held === undefined) return undefined;
  const name = 'number' in held ? `task ${held.number}` : `'${held.heading}'`;
  return { items: held.items, of: name, where: name, noun: 'Item' };
};

const holderOf = (
  source: ResolveSource,
  ref: ItemParent,
  target: Target,
): ItemHolder | undefined =>
  ref.kind === 'walk'
    ? walkHolder(source, ref)
    : ref.kind === 'spec'
      ? specHolder(source, ref)
      : openSpecHolder(source, ref, target);

const countItems = (n: number): string => `${n} item${n === 1 ? '' : 's'}`;

/** Resolves a list item (add-list-items-and-quick-decisions D1, D3): its parent first, then the path. */
const resolveItem = (
  source: ResolveSource,
  ref: ItemParent,
  path: readonly number[],
): Result<Target, Unresolved> => {
  const { item: _item, ...bare } = ref;
  const parent = resolveParsed(source, bare);
  if (!parent.ok) return parent;
  const canonical = parseTarget(parent.value.ref);
  const holder = canonical.ok
    ? holderOf(source, canonical.value as ItemParent, parent.value)
    : undefined;
  if (holder === undefined || !canonical.ok)
    return unresolved(`${parent.value.label} has no list items`);
  let items = holder.items;
  for (let depth = 0; depth < path.length; depth++) {
    const n = path[depth] ?? 0;
    if (items[n - 1] === undefined) {
      const within =
        depth === 0
          ? holder.where
          : `item ${itemNumber(path.slice(0, depth))} of ${holder.where}`;
      return unresolved(`${within} has ${countItems(items.length)}`);
    }
    items = items[n - 1]?.items ?? [];
  }
  const item = itemAt(holder.items, path) as ListItem;
  return ok({
    ref: formatReference({ ...(canonical.value as ItemParent), item: path }),
    kind: 'item',
    label: `${holder.noun} ${itemNumber(path)} of ${holder.of}`,
    text: item.text,
    ...withOptions(item.options),
  });
};

const resolveParsed = (
  source: ResolveSource,
  ref: Reference,
): Result<Target, Unresolved> => {
  switch (ref.kind) {
    case 'patch':
      return resolvePatch(source, ref);
    case 'code':
      return resolveCode(source, ref);
    case 'spec':
      return resolveSpec(source, ref);
    case 'openspec':
      return resolveOpenSpec(source, ref);
    case 'walk':
      return resolveWalk(source, ref);
    case 'asset':
      return source.assets.includes(ref.path)
        ? ok({
            ref: formatReference(ref),
            kind: 'asset',
            label: `Image ${ref.path}`,
            text: ref.path,
          })
        : unresolved(`no asset ${ref.path}`, closest(ref.path, source.assets));
    case 'bundle':
      return ok({
        ref: 'bundle',
        kind: 'bundle',
        label: 'The change',
        text: bundleText(source),
      });
  }
};

/** The text of the change as a whole: its title and summary. */
export const bundleText = (source: ResolveSource): string =>
  source.bundle === undefined
    ? ''
    : `${source.bundle.title}\n\n${source.bundle.summary}`;

/** Resolves a reference (or `bundle`) against an index: its target, or why it has none. */
export const resolveReference = (
  source: ResolveSource,
  text: string,
): Result<Target, Unresolved> => {
  const parsed = parseTarget(text);
  if (!parsed.ok) return err(parsed.error);
  const ref = parsed.value;
  return (ref.kind === 'walk' ||
    ref.kind === 'spec' ||
    ref.kind === 'openspec') &&
    ref.item !== undefined
    ? resolveItem(source, ref, ref.item)
    : resolveParsed(source, ref);
};
