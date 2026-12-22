import type { Target, VersionSource } from '../index/types.js';
import type { Reference } from '../references/parse.js';
import type { Anchor, PlacementResult } from './schema.js';

/** The answer of {@link placeAnchor}: the result and, unless outdated, the target in the later version. */
export interface Placement {
  readonly result: PlacementResult;
  readonly target?: string;
}

/**
 * What placing reads of a version (lean-version-index D4): its skeleton and the parts of the files
 * `placementFiles` names.
 */
export type PlaceSource = VersionSource;

const sameKind = (target: Target, kind: Target['kind']): boolean =>
  target.kind === kind;

/** A target of the same kind whose text equals the snapshot; a block in the same step first. */
export const findEqual = (
  anchor: Anchor,
  ref: Reference,
  targets: readonly Target[],
  kind: Target['kind'],
): Placement | undefined => {
  const equal = targets.filter(
    (t) =>
      sameKind(t, kind) &&
      t.text === anchor.snapshot &&
      t.ref !== anchor.target,
  );
  const sameStep =
    ref.kind === 'walk'
      ? equal.find((t) => t.ref.startsWith(`walk:${ref.step}/`))
      : undefined;
  const found = sameStep ?? equal[0];
  return found === undefined
    ? undefined
    : { result: 'moved', target: found.ref };
};
