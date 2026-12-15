import {
  NO_PARTS,
  placeAnchor,
  placementFiles,
  type Anchor,
  type FileParts,
  type PlaceSource,
  type PlacementResult,
  type VersionIndex,
} from '@changebook/format';

/** Where a thread sits in a version after following every version in between. */
export interface Placed {
  readonly result: PlacementResult;
  readonly target?: string;
}

/** The placement in the thread's own version: where it was made. */
export const placedAtOrigin = (anchor: Anchor): Placed => ({
  result: 'same',
  target: anchor.target,
});

/**
 * One step along the chain of versions (add-api D6): places the anchor, as it stood in `from`, into the next
 * version. Moves accumulate; once changed it stays changed, once outdated it stays outdated; a thread back at
 * its first target is `same`.
 */
export const placeStep = (
  anchor: Anchor,
  previous: Placed,
  fromVersion: number,
  from: PlaceSource,
  to: PlaceSource,
): Placed => {
  if (previous.result === 'outdated' || previous.target === undefined)
    return { result: 'outdated' };
  const step = placeAnchor(
    { ...anchor, version: fromVersion, target: previous.target },
    from,
    to,
  );
  if (step.result === 'outdated' || step.target === undefined)
    return { result: 'outdated' };
  const result: PlacementResult =
    previous.result === 'changed' || step.result === 'changed'
      ? 'changed'
      : step.target === anchor.target
        ? 'same'
        : 'moved';
  return { result, target: step.target };
};

/** What the placer reads of a bundle's versions (lean-version-index D4). */
export interface PlaceVersions {
  /** A version's skeleton. */
  readonly index: (version: number) => Promise<VersionIndex>;
  /** The parts of the named files of a version. */
  readonly parts: (
    version: number,
    paths: readonly string[],
  ) => Promise<FileParts>;
}

/**
 * Places anchors into later versions, step by step, remembering each step: versions and anchors never change,
 * so a step once taken holds. Before each step it loads only the files {@link placementFiles} names for the
 * anchor's target as placed so far (lean-version-index D4): none for a target that is not a file, else the one
 * file it continues as in the later version.
 */
export const createPlacer = () => {
  const memo = new Map<string, Placed>();
  const step = async (
    anchor: Anchor,
    previous: Placed,
    v: number,
    versions: PlaceVersions,
  ): Promise<Placed> => {
    if (previous.result === 'outdated' || previous.target === undefined)
      return { result: 'outdated' };
    const from = await versions.index(v - 1);
    const to = await versions.index(v);
    const paths = placementFiles(previous.target, from, to);
    const parts =
      paths.length === 0 ? NO_PARTS : await versions.parts(v, paths);
    return placeStep(
      anchor,
      previous,
      v - 1,
      { ...from, parts: NO_PARTS },
      { ...to, parts },
    );
  };
  return {
    /** The placement of the thread `key` (unique per bundle and thread) in `version`. */
    place: async (
      key: string,
      anchor: Anchor,
      version: number,
      versions: PlaceVersions,
    ): Promise<Placed> => {
      let placed = placedAtOrigin(anchor);
      for (let v = anchor.version + 1; v <= version; v++) {
        const id = `${key}\u0000${v}`;
        const known = memo.get(id);
        placed = known ?? (await step(anchor, placed, v, versions));
        if (known === undefined) memo.set(id, placed);
      }
      return placed;
    },
    /** Forgets the steps of keys that start with a prefix (a deleted bundle). */
    forget: (prefix: string): void => {
      for (const id of memo.keys()) if (id.startsWith(prefix)) memo.delete(id);
    },
  };
};

/** A {@link createPlacer} placer. */
export type Placer = ReturnType<typeof createPlacer>;
