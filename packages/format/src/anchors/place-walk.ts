import { readTarget, type ResolveSource } from '../index/resolve.js';
import {
  encodeNode,
  formatReference,
  parseTarget,
  type Reference,
} from '../references/parse.js';
import type { Block, Step } from '../walkthrough/parse.js';
import { ITEM_SIMILARITY, wordSimilarity } from './follow.js';
import { findEqual, type Placement, type PlaceSource } from './placement.js';
import type { Anchor } from './schema.js';

/** The most similar of some texts to a text, if at least {@link ITEM_SIMILARITY}; ties go to the first. */
const mostSimilar = <T>(
  text: string,
  candidates: readonly T[],
  textOf: (candidate: T) => string,
): T | undefined => {
  let best: T | undefined;
  let bestScore = ITEM_SIMILARITY;
  for (const candidate of candidates) {
    const score = wordSimilarity(text, textOf(candidate));
    if (score > bestScore || (best === undefined && score >= bestScore)) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
};

/**
 * The step of a later version that continues a step (add-plan-phase D7): the same slug; else the step whose heading
 * is most similar to the old heading (at least {@link ITEM_SIMILARITY}); else the step holding the most blocks
 * with the old step's block texts.
 */
export const followStep = (
  from: ResolveSource,
  to: ResolveSource,
  slug: string,
): Step | undefined => {
  const steps = to.walkthrough?.steps ?? [];
  const same = steps.find((s) => s.slug === slug);
  if (same !== undefined) return same;
  const old = from.walkthrough?.steps.find((s) => s.slug === slug);
  if (old === undefined) return undefined;
  const similar = mostSimilar(
    old.heading,
    steps.filter((s) => s.heading !== ''),
    (s) => s.heading,
  );
  if (similar !== undefined) return similar;
  const texts = new Set(old.blocks.map((b) => b.text));
  let best: Step | undefined;
  let most = 0;
  for (const step of steps) {
    const equal = step.blocks.filter((b) => texts.has(b.text)).length;
    if (equal > most) {
      best = step;
      most = equal;
    }
  }
  return best;
};

type WalkRef = Extract<Reference, { kind: 'walk' }>;

/** The block of a walkthrough reference. */
const blockOf = (source: ResolveSource, ref: WalkRef): Block | undefined =>
  source.walkthrough?.steps.find((s) => s.slug === ref.step)?.blocks[
    (ref.block ?? 0) - 1
  ];

/**
 * Places a box of a diagram (add-rows-and-diagram-parts D8): its id in the block that continues its diagram, else in
 * any diagram of the step that continues its step; else the only new box of that step with the same name.
 */
const placeNode = (
  anchor: Anchor,
  ref: WalkRef & { readonly node: string },
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  const { node, ...bare } = ref;
  const placed = (parent: string, id: string, label: string): Placement => {
    const target = `${parent}/${encodeNode(id)}`;
    return {
      result:
        label !== anchor.snapshot
          ? 'changed'
          : target === anchor.target
            ? 'same'
            : 'moved',
      target,
    };
  };
  const inBlock = (
    parent: string,
    block: Block | undefined,
  ): Placement | undefined => {
    const found = block?.diagram?.nodes.find((n) => n.id === node);
    return found === undefined
      ? undefined
      : placed(parent, found.id, found.label);
  };
  const oldBlock = blockOf(from, ref);
  const parent = placeWalk(
    {
      version: anchor.version,
      target: formatReference(bare),
      snapshot: oldBlock?.text ?? '',
    },
    bare,
    from,
    to,
  ).target;
  const parsed = parent === undefined ? undefined : parseTarget(parent);
  const continued =
    parent !== undefined && parsed?.ok === true && parsed.value.kind === 'walk'
      ? inBlock(parent, blockOf(to, parsed.value))
      : undefined;
  if (continued !== undefined) return continued;
  const step = followStep(from, to, ref.step);
  if (step === undefined) return { result: 'outdated' };
  const at = (block: Block): string => `walk:${step.slug}/${block.n}`;
  for (const block of step.blocks) {
    const found = inBlock(at(block), block);
    if (found !== undefined) return found;
  }
  const old = oldBlock?.diagram?.nodes ?? [];
  const label = old.find((n) => n.id === node)?.label;
  if (label === undefined || old.filter((n) => n.label === label).length !== 1)
    return { result: 'outdated' };
  const namesakes = step.blocks.flatMap((block) =>
    (block.diagram?.nodes ?? [])
      .filter((n) => n.label === label && !old.some((o) => o.id === n.id))
      .map((n) => placed(at(block), n.id, n.label)),
  );
  return namesakes.length === 1 && namesakes[0] !== undefined
    ? namesakes[0]
    : { result: 'outdated' };
};

/**
 * Places a walkthrough block (add-plan-phase D7) in the step that continues its step: equal text (`same` or
 * `moved`), else the most similar block of the same kind (`changed`), else the same number (`changed`), else equal
 * text in any step (`moved`), else `outdated`.
 */
const placeBlock = (
  anchor: Anchor,
  ref: WalkRef & { readonly block: number },
  from: ResolveSource,
  to: PlaceSource,
): Placement => {
  const step = followStep(from, to, ref.step);
  const blocks = step?.blocks ?? [];
  const at = (n: number): string => `walk:${step?.slug ?? ref.step}/${n}`;
  const nearest = <T extends { readonly n: number }>(
    found: readonly T[],
  ): T | undefined =>
    found.reduce<T | undefined>(
      (best, b) =>
        best === undefined ||
        Math.abs(b.n - ref.block) < Math.abs(best.n - ref.block)
          ? b
          : best,
      undefined,
    );
  const equal = nearest(blocks.filter((b) => b.text === anchor.snapshot));
  if (equal !== undefined)
    return {
      result: at(equal.n) === anchor.target ? 'same' : 'moved',
      target: at(equal.n),
    };
  const kind = from.walkthrough?.steps.find((s) => s.slug === ref.step)?.blocks[
    ref.block - 1
  ]?.kind;
  const similar = mostSimilar(
    anchor.snapshot,
    blocks.filter((b) => kind === undefined || b.kind === kind),
    (b) => b.text,
  );
  if (similar !== undefined)
    return { result: 'changed', target: at(similar.n) };
  if (blocks[ref.block - 1] !== undefined)
    return { result: 'changed', target: at(ref.block) };
  return findEqual(anchor, ref, to.targets, 'block') ?? { result: 'outdated' };
};

/** Places a step: equal text anywhere, else the step that continues it (`changed`). */
const placeStep = (
  anchor: Anchor,
  ref: WalkRef,
  from: ResolveSource,
  to: PlaceSource,
): Placement => {
  const equal = findEqual(anchor, ref, to.targets, 'step');
  if (equal !== undefined) return equal;
  const step = followStep(from, to, ref.step);
  return step === undefined
    ? { result: 'outdated' }
    : { result: 'changed', target: `walk:${step.slug}` };
};

/** Places a walkthrough step, block or box in the step that continues its step. */
export const placeWalk = (
  anchor: Anchor,
  ref: WalkRef,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  if (ref.node !== undefined)
    return placeNode(anchor, { ...ref, node: ref.node }, from, to);
  const here = readTarget(to, to.parts, anchor.target);
  if (here.ok && here.value.text === anchor.snapshot)
    return { result: 'same', target: here.value.ref };
  return ref.block !== undefined
    ? placeBlock(anchor, { ...ref, block: ref.block }, from, to)
    : placeStep(anchor, ref, from, to);
};
