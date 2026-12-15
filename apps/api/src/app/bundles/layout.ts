import { join } from 'node:path';

/**
 * The data folder (add-api D1):
 *
 * ```
 * $CHANGEBOOK_DATA/
 *   auth.json                hashed sessions and tokens
 *   tmp/                     uploads in progress (emptied at start)
 *   deleted/<id>-<time>/     deleted changes, removed for good 30 days later (D11)
 *   bundles/<id>/
 *     versions/<n>/          the unpacked bundle, never changed after its rename into place
 *     versions/<n>.tar.gz    the archive as uploaded
 *     versions/<n>.meta.json publishedAt, sha256, size, publisher, warnings
 *     versions/<n>.index.json the format's index (derived; rebuilt when the indexer changes)
 *     log.jsonl              every change that is not a version
 * ```
 */
export interface DataLayout {
  readonly root: string;
  readonly tmp: string;
  readonly deleted: string;
  readonly bundles: string;
  readonly bundle: (id: string) => string;
  readonly log: (id: string) => string;
  readonly versions: (id: string) => string;
  readonly version: (id: string, n: number) => string;
  readonly archive: (id: string, n: number) => string;
  readonly meta: (id: string, n: number) => string;
  readonly index: (id: string, n: number) => string;
}

/** The paths of a data folder. Ids and numbers must be checked before (they are joined as they are). */
export const dataLayout = (root: string): DataLayout => {
  const bundles = join(root, 'bundles');
  const versions = (id: string): string => join(bundles, id, 'versions');
  return {
    root,
    tmp: join(root, 'tmp'),
    deleted: join(root, 'deleted'),
    bundles,
    bundle: (id) => join(bundles, id),
    log: (id) => join(bundles, id, 'log.jsonl'),
    versions,
    version: (id, n) => join(versions(id), String(n)),
    archive: (id, n) => join(versions(id), `${n}.tar.gz`),
    meta: (id, n) => join(versions(id), `${n}.meta.json`),
    index: (id, n) => join(versions(id), `${n}.index.json`),
  };
};

/** How long a deleted change is kept aside before it is removed for good (D11). */
export const DELETED_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** The name a deleted change's folder gets: `<id>-<yyyymmddThhmmssmmmZ>`. */
export const deletedName = (id: string, at: Date): string =>
  `${id}-${at.toISOString().replace(/[-:.]/g, '')}`;

/** When a folder of `deleted/` was deleted, from its name; `undefined` for a name not made by {@link deletedName}. */
export const deletedAt = (name: string): Date | undefined => {
  const match = /-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z$/.exec(
    name,
  );
  if (match === null) return undefined;
  const [, y, mo, d, h, mi, s, ms] = match;
  const at = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`);
  return Number.isNaN(at.getTime()) ? undefined : at;
};
