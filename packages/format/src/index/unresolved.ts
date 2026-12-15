import type { Option } from '../markdown/items.js';
import { err, type Result } from '../result.js';
import type { Location, VersionIndex } from './types.js';

/** Why a reference does not resolve, or (`not-loaded`) why its text cannot be read yet. */
export interface Unresolved {
  readonly code: 'bad-reference' | 'unresolved-reference' | 'not-loaded';
  readonly reason: string;
  readonly suggestions?: readonly string[];
}

/** The skeleton data locating needs (a whole {@link VersionIndex} will do). */
export type ResolveSource = Pick<
  VersionIndex,
  | 'bundle'
  | 'files'
  | 'walkthrough'
  | 'openspec'
  | 'context'
  | 'contextFiles'
  | 'assets'
>;

/** A target as resolution finds it: its text only when it was read (or is not a file's). */
export type Found = Location & { readonly text?: string };

export const unresolved = (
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

export const notLoaded = (path: string): Result<never, Unresolved> =>
  err({
    code: 'not-loaded',
    reason: `the diff and contents of ${path} are not loaded`,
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

export const withOptions = (
  options: readonly Option[] | undefined,
): { readonly options?: readonly Option[] } =>
  options === undefined ? {} : { options };
