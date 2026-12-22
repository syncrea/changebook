import { heldBy, type ItemHolder, type ItemParent } from '../index/resolve.js';
import type { Target } from '../index/types.js';
import {
  formatReference,
  parseTarget,
  type PartPath,
} from '../references/parse.js';
import { follow, type Followed } from './follow.js';
import { messageRules, noteRules, ROW_RULES } from './part-rules.js';
import { followStep } from './place-walk.js';
import type { Placement, PlaceSource } from './placement.js';
import type { Anchor } from './schema.js';

/** The reference prefix of the document or step an item or row belongs to. */
export const familyOf = (ref: ItemParent): string =>
  ref.kind === 'walk'
    ? `walk:${ref.step}/`
    : ref.kind === 'spec'
      ? `spec:${ref.capability}#`
      : `openspec:${ref.document}`;

/** Follows a part of a target into the target that continues it, by comparing what both hold. */
const followPart = (
  part: PartPath,
  old: ItemHolder,
  now: ItemHolder,
): Followed | undefined => {
  const at = part.n - 1;
  if (part.kind === 'row') return follow(old.rows, at, now.rows, ROW_RULES);
  if (old.diagram === undefined || now.diagram === undefined) return undefined;
  return part.kind === 'message'
    ? follow(
        old.diagram.messages,
        at,
        now.diagram.messages,
        messageRules(old.diagram, now.diagram),
      )
    : follow(
        old.diagram.notes,
        at,
        now.diagram.notes,
        noteRules(old.diagram, now.diagram),
      );
};

const holds = (
  holder: Pick<ItemHolder, 'rows' | 'diagram'>,
  kind: PartPath['kind'],
): boolean =>
  (kind === 'row'
    ? holder.rows
    : kind === 'message'
      ? (holder.diagram?.messages ?? [])
      : (holder.diagram?.notes ?? [])
  ).length > 0;

/**
 * The target that continues the parent of a part: the parent as it is placed itself or, when that holds no such parts
 * in a walkthrough, the only block of the continuing step that does.
 */
const continuingHolder = (
  parent: ItemParent,
  placedParent: string | undefined,
  kind: PartPath['kind'],
  from: PlaceSource,
  to: PlaceSource,
): ItemParent | undefined => {
  const parsed =
    placedParent === undefined ? undefined : parseTarget(placedParent);
  const placed = parsed?.ok === true ? (parsed.value as ItemParent) : undefined;
  const held = placed === undefined ? undefined : heldBy(to, placed);
  if (held?.ok === true && holds(held.value.holder, kind)) return placed;
  if (parent.kind !== 'walk') return placed;
  const step = followStep(from, to, parent.step);
  const blocks = step?.blocks.filter((block) => holds(block, kind)) ?? [];
  const [only] = blocks;
  return step !== undefined && only !== undefined && blocks.length === 1
    ? { kind: 'walk', step: step.slug, block: only.n }
    : placed;
};

/**
 * An equal row in another table of the same document or step, when the earlier version had it only in the commented
 * place (else the equal row is another one).
 */
const rowElsewhere = (
  anchor: Anchor,
  parent: ItemParent,
  text: string,
  from: PlaceSource,
  to: PlaceSource,
): Placement | undefined => {
  const step =
    parent.kind === 'walk' ? followStep(from, to, parent.step) : undefined;
  const equalRows = (source: PlaceSource, family: string): readonly Target[] =>
    source.targets.filter(
      (t) => t.kind === 'row' && t.text === text && t.ref.startsWith(family),
    );
  if (equalRows(from, familyOf(parent)).length !== 1) return undefined;
  const [found] = equalRows(
    to,
    step === undefined ? familyOf(parent) : `walk:${step.slug}/`,
  );
  return found === undefined
    ? undefined
    : {
        result: found.ref === anchor.target ? 'same' : 'moved',
        target: found.ref,
      };
};

/**
 * Places an anchor on a table row, a message or a note (add-rows-and-diagram-parts D7): in the target that
 * continues its parent (`placedParent`), by comparing the whole list of both versions. Never by its number alone.
 */
export const placePart = (
  anchor: Anchor,
  ref: ItemParent & { readonly part: PartPath },
  placedParent: string | undefined,
  from: PlaceSource,
  to: PlaceSource,
): Placement => {
  const { part, ...parent } = ref;
  const old = heldBy(from, parent);
  if (!old.ok) return { result: 'outdated' };
  const placed = continuingHolder(parent, placedParent, part.kind, from, to);
  const now = placed === undefined ? undefined : heldBy(to, placed);
  const found =
    now?.ok === true
      ? followPart(part, old.value.holder, now.value.holder)
      : undefined;
  const at = (n: number): string =>
    formatReference({
      ...(placed as ItemParent),
      part: { kind: part.kind, n: n + 1 },
    });
  if (found?.equal === true) {
    const target = at(found.at);
    return { result: target === anchor.target ? 'same' : 'moved', target };
  }
  const row =
    part.kind === 'row' ? old.value.holder.rows[part.n - 1] : undefined;
  const elsewhere =
    row === undefined
      ? undefined
      : rowElsewhere(anchor, parent, row.text, from, to);
  if (elsewhere !== undefined) return elsewhere;
  return found === undefined
    ? { result: 'outdated' }
    : { result: 'changed', target: at(found.at) };
};
