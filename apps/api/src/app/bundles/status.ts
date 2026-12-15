import type {
  Author,
  BundleStatus,
  StatusBody,
} from '@changebook/format/contract';

import type { BundleStore } from './store.js';

/** What setting a status did: `undefined` for an unknown change. */
export interface StatusChange {
  readonly before: BundleStatus;
  readonly after: BundleStatus;
}

/**
 * Sets a change's status by hand (`PATCH /api/bundles/:id`, D4): `draft`, `in-review`, `merged` or `closed`, from any
 * status (`draft` and `in-review` reopen a merged or closed change). Setting the status it has writes nothing.
 */
export const setStatus = (
  store: BundleStore,
  id: string,
  status: StatusBody['status'],
  author: Author,
): Promise<StatusChange | undefined> =>
  store.transact(id, async (tx) => {
    const before = tx.record()?.state.status;
    if (before === undefined) return undefined;
    if (before !== status) await tx.append({ type: 'status', author, status });
    return { before, after: status };
  });
