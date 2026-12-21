import { diffArrays, diffWords } from 'diff';

/** How similar a text must be to count as the reworded form of another one (add-list-items-and-quick-decisions D3). */
export const ITEM_SIMILARITY = 0.6;

/** The share of words two texts have in common (jsdiff's `diffWords`): 1 for equal texts, 0 for nothing alike. */
export const wordSimilarity = (a: string, b: string): number => {
  const count = (text: string): number =>
    text.split(/\s+/).filter((word) => word !== '').length;
  const total = count(a) + count(b);
  if (total === 0) return 1;
  const common = diffWords(a, b)
    .filter((part) => !part.added && !part.removed)
    .reduce((sum, part) => sum + count(part.value), 0);
  return (2 * common) / total;
};

/** How the entries of a list are compared by {@link follow}. */
export interface FollowRules<T> {
  /** Whether an old and a new entry are the same one, unchanged. */
  readonly equal: (old: T, now: T) => boolean;
  /** The words of an entry, for the similarity. */
  readonly text: (entry: T) => string;
  /** A name an entry keeps when the rest is rewritten (a row's first cell); `''` is none. */
  readonly name?: (entry: T) => string;
  /** Whether a new entry may be the changed form of an old one at all (a message keeps an end). Default: yes. */
  readonly related?: (old: T, now: T) => boolean;
}

/** Where an entry is in the later list (0-based), and whether it is unchanged. */
export interface Followed {
  readonly at: number;
  readonly equal: boolean;
}

/** The entry of `indices` nearest to `at`; the first of two equally near. */
const nearest = (indices: readonly number[], at: number): number | undefined =>
  indices.reduce<number | undefined>(
    (best, i) =>
      best === undefined || Math.abs(i - at) < Math.abs(best - at) ? i : best,
    undefined,
  );

/** The entries both lists keep in the same order: old index → new index. */
const pairsOf = <T>(
  old: readonly T[],
  now: readonly T[],
  equal: (old: T, now: T) => boolean,
): ReadonlyMap<number, number> => {
  const pairs = new Map<number, number>();
  let i = 0;
  let j = 0;
  for (const part of diffArrays([...old], [...now], { comparator: equal })) {
    if (part.added) j += part.count;
    else if (part.removed) i += part.count;
    else for (let k = 0; k < part.count; k++) pairs.set(i++, j++);
  }
  return pairs;
};

const indicesOf = (list: readonly unknown[]): readonly number[] =>
  list.map((_, i) => i);

/** Both lists compared: what is paired, and the new entries that are not. */
interface Compared<T> {
  readonly old: readonly T[];
  readonly now: readonly T[];
  readonly rules: FollowRules<T>;
  readonly pairs: ReadonlyMap<number, number>;
  readonly free: readonly number[];
}

/** The new entry with the name of an old one, when no other entry on either side has it. */
const namesake = <T>(
  { old, now, rules, free }: Compared<T>,
  index: number,
): number | undefined => {
  const nameOf = rules.name ?? (() => '');
  const name = nameOf(old[index] as T);
  if (name === '' || old.filter((o) => nameOf(o) === name).length !== 1)
    return undefined;
  const [only, ...more] = indicesOf(now).filter(
    (n) => nameOf(now[n] as T) === name,
  );
  return only !== undefined && more.length === 0 && free.includes(only)
    ? only
    : undefined;
};

const isRelated = <T>(
  { old, now, rules }: Compared<T>,
  index: number,
  n: number,
): boolean => rules.related?.(old[index] as T, now[n] as T) ?? true;

const scoreOf = <T>(compared: Compared<T>, index: number, n: number): number =>
  isRelated(compared, index, n)
    ? wordSimilarity(
        compared.rules.text(compared.old[index] as T),
        compared.rules.text(compared.now[n] as T),
      )
    : 0;

/** Whether a new entry without a partner fits another old one better: it is equal, has its name, or is more similar. */
const isAnothers = <T>(
  compared: Compared<T>,
  at: number,
  n: number,
): boolean => {
  const { old, now, rules, pairs, free } = compared;
  const own = scoreOf(compared, at, n);
  return indicesOf(old)
    .filter((o) => o !== at && !pairs.has(o))
    .some((o) => {
      if (free.some((f) => rules.equal(old[o] as T, now[f] as T)))
        return rules.equal(old[o] as T, now[n] as T);
      const theirs = scoreOf(compared, o, n);
      return (
        namesake(compared, o) === n ||
        (theirs >= ITEM_SIMILARITY && theirs > own)
      );
    });
};

/** The most similar of some new entries, the nearest of equally similar ones. */
const mostSimilar = <T>(
  compared: Compared<T>,
  at: number,
  candidates: readonly number[],
): number | undefined => {
  const scored = candidates
    .map((n) => ({ n, own: scoreOf(compared, at, n) }))
    .filter(
      ({ n, own }) => own >= ITEM_SIMILARITY && !isAnothers(compared, at, n),
    );
  const best = Math.max(...scored.map(({ own }) => own));
  return nearest(
    scored.filter(({ own }) => own === best).map(({ n }) => n),
    at,
  );
};

/** The changed form of an entry that has no equal one: by its name, its words, or its place between its neighbours. */
const changedForm = <T>(
  compared: Compared<T>,
  at: number,
): number | undefined => {
  const { old, now, pairs, free } = compared;
  const named = namesake(compared, at);
  if (named !== undefined) return named;
  const before = [...pairs].filter(([o]) => o < at).at(-1);
  const after = [...pairs].find(([o]) => o > at);
  const gap = free.filter(
    (n) => n > (before?.[1] ?? -1) && n < (after?.[1] ?? now.length),
  );
  const similar =
    mostSimilar(compared, at, gap) ?? mostSimilar(compared, at, free);
  if (similar !== undefined) return similar;
  // Rewritten in place: its neighbours still stand (at least one is there), and one new entry only is between them.
  const [only, ...more] = gap;
  const isBetweenItsNeighbours =
    (before !== undefined || after !== undefined) &&
    (before?.[0] ?? -1) === at - 1 &&
    (after?.[0] ?? old.length) === at + 1;
  return only !== undefined &&
    more.length === 0 &&
    isBetweenItsNeighbours &&
    isRelated(compared, at, only) &&
    !isAnothers(compared, at, only)
    ? only
    : undefined;
};

/**
 * Finds the entry `at` of an old list in a new one by comparing the lists as a whole (add-rows-and-diagram-parts D7):
 * the entry the comparison pairs it with, or an equal one elsewhere (`equal`); else, changed, the only one with the
 * same name, the most similar one without a partner (between the same neighbours first), or the only new one between
 * the same neighbours. `undefined` when nothing fits: never the entry that only has its number. An entry that fits
 * another old one better is that one's.
 */
export const follow = <T>(
  old: readonly T[],
  at: number,
  now: readonly T[],
  rules: FollowRules<T>,
): Followed | undefined => {
  const entry = old[at];
  if (entry === undefined) return undefined;
  const pairs = pairsOf(old, now, rules.equal);
  const taken = new Set(pairs.values());
  const free = indicesOf(now).filter((n) => !taken.has(n));
  const kept =
    pairs.get(at) ??
    nearest(
      free.filter((n) => rules.equal(entry, now[n] as T)),
      at,
    );
  if (kept !== undefined) return { at: kept, equal: true };
  const changed = changedForm({ old, now, rules, pairs, free }, at);
  return changed === undefined ? undefined : { at: changed, equal: false };
};
