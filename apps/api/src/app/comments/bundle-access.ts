import type { FileParts, VersionIndex } from '@changebook/format';
import { commentIdSchema } from '@changebook/format/contract';

import { apiError, notFound } from '../../lib/api-error.js';
import type { BundleRecord, BundleStore } from '../bundles/store.js';

/** A comment id from a path, or a 404. */
export const commentParam = (id: string): string => {
  if (!commentIdSchema.safeParse(id).success) throw notFound('no such comment');
  return id;
};

/** The bundle as the store holds it, or a 404. */
export const recordOr404 = (store: BundleStore, id: string): BundleRecord => {
  const record = store.get(id);
  if (record === undefined) throw notFound('no such change');
  return record;
};

/** A version's index (its skeleton), or a 404 for a version the bundle does not have. */
export const indexOr404 = async (
  store: BundleStore,
  id: string,
  version: number,
): Promise<VersionIndex> => {
  const index = await store.versionIndex(id, version);
  if (index === undefined)
    throw apiError(404, 'not-found', `there is no version ${version}`, {
      version,
    });
  return index;
};

/** The parts of the named files of a version (lean-version-index D4), or a 404 for a version the bundle does not have. */
export const partsOr404 = async (
  store: BundleStore,
  id: string,
  version: number,
  paths: readonly string[],
): Promise<FileParts> => {
  const parts = await store.fileParts(id, version, paths);
  if (parts === undefined)
    throw apiError(404, 'not-found', `there is no version ${version}`, {
      version,
    });
  return parts;
};
