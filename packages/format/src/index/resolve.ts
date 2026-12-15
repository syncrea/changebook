import { itemAt, itemNumber, type ListItem } from '../markdown/items.js';
import {
  formatReference,
  parseTarget,
  type Reference,
} from '../references/parse.js';
import { err, ok, type Result } from '../result.js';
import { fileTargetRefs, resolveCode, resolvePatch } from './file-targets.js';
import type { FileParts, Location, Target, VersionIndex } from './types.js';
import {
  closest,
  unresolved,
  withOptions,
  type Found,
  type ResolveSource,
  type Unresolved,
} from './unresolved.js';

export {
  CONTEXT_FOLDER,
  contentLines,
  contentPath,
  contextPath,
  diffSide,
  diffText,
  fileTargetRefs,
  findTouchedFile,
  inDiff,
} from './file-targets.js';
export { closest, type ResolveSource, type Unresolved } from './unresolved.js';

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
  target: Location,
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
  target: Location,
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
  const parent = resolveParsed(source, undefined, bare);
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
  parts: FileParts | undefined,
  ref: Reference,
): Result<Found, Unresolved> => {
  switch (ref.kind) {
    case 'patch':
      return resolvePatch(source, parts, ref);
    case 'code':
      return resolveCode(source, parts, ref);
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

const resolve = (
  source: ResolveSource,
  parts: FileParts | undefined,
  text: string,
): Result<Found, Unresolved> => {
  const parsed = parseTarget(text);
  if (!parsed.ok) return err(parsed.error);
  const ref = parsed.value;
  return (ref.kind === 'walk' ||
    ref.kind === 'spec' ||
    ref.kind === 'openspec') &&
    ref.item !== undefined
    ? resolveItem(source, ref, ref.item)
    : resolveParsed(source, parts, ref);
};

/**
 * Locates a reference (or `bundle`) in a version's skeleton (lean-version-index D2): its kind, label, path, lines
 * and options, or why it does not resolve, with suggestions. Reads no file.
 */
export const locateReference = (
  source: ResolveSource,
  text: string,
): Result<Location, Unresolved> => {
  const found = resolve(source, undefined, text);
  if (!found.ok) return found;
  const { text: _text, ...location } = found.value;
  return ok(location);
};

/**
 * Reads a reference's target with its text (lean-version-index D2): located in the skeleton, the text of a diff,
 * hunk, run or `code:` target read from that one file's parts. `not-loaded` when they are not in `parts`.
 */
export const readTarget = (
  source: ResolveSource,
  parts: FileParts,
  text: string,
): Result<Target, Unresolved> =>
  resolve(source, parts, text) as Result<Target, Unresolved>;

/** No file parts: for reading targets that are not files. */
export const NO_PARTS: FileParts = () => undefined;

/**
 * Every target of a version, without the text of file targets: the stored targets that are not files, and the
 * diff, each hunk, each run of changed lines and the content of each touched file and context file, derived from
 * the summaries. In the order the index lists them: `bundle`, files, context files, OpenSpec, walkthrough, assets.
 */
export const targetsOf = (
  index: ResolveSource & Pick<VersionIndex, 'targets'>,
): readonly Location[] => {
  const located = (ref: string): readonly Location[] => {
    const found = locateReference(index, ref);
    return found.ok ? [found.value] : [];
  };
  return [
    ...index.targets.filter((t) => t.kind === 'bundle'),
    ...index.files.flatMap((file) => fileTargetRefs(file).flatMap(located)),
    ...index.contextFiles
      .filter((c) => !index.files.some((file) => file.path === c.path))
      .flatMap((c) => located(formatReference({ kind: 'code', path: c.path }))),
    ...index.targets.filter((t) => t.kind !== 'bundle'),
  ];
};
