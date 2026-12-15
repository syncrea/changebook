import {
  bundleStatusSchema,
  type BundleStatus,
  type BundleSummary,
} from '@changebook/format/contract';

/** The list's status filter: the open ones (the default), all, or one status. */
export type StatusFilter = 'open' | 'all' | BundleStatus;

/** The list's filters, as they stand in the URL (`/?status=&repo=&q=`). */
export interface ListFilters {
  readonly status: StatusFilter;
  readonly repo: string;
  readonly q: string;
}

/** The statuses a change is "open" in. */
export const OPEN_STATUSES: readonly BundleStatus[] = [
  'draft',
  'in-review',
  'changes-requested',
  'approved',
];

/** The filters of query parameters; anything unknown is left at its default. */
export const filtersOf = (
  params: Readonly<Record<string, string | undefined>>,
): ListFilters => {
  const status = params['status'];
  return {
    status:
      status === 'all' || bundleStatusSchema.safeParse(status).success
        ? (status as StatusFilter)
        : 'open',
    repo: params['repo']?.trim() ?? '',
    q: params['q']?.trim() ?? '',
  };
};

/** The query parameters of filters: defaults left out, so the plain list is `/`. */
export const paramsOf = (
  filters: ListFilters,
): Record<string, string | null> => ({
  status: filters.status === 'open' ? null : filters.status,
  repo: filters.repo === '' ? null : filters.repo,
  q: filters.q === '' ? null : filters.q,
});

/** Open changes first, then the most recently updated. */
export const sortChanges = (
  changes: readonly BundleSummary[],
): readonly BundleSummary[] =>
  [...changes].sort((a, b) => {
    const open =
      Number(OPEN_STATUSES.includes(b.status)) -
      Number(OPEN_STATUSES.includes(a.status));
    return open !== 0 ? open : b.updatedAt.localeCompare(a.updatedAt);
  });

/** The repos to pick from: those of the changes shown, and the one picked even when nothing is left of it. */
export const repoNames = (
  changes: readonly BundleSummary[],
  picked: string,
): readonly string[] =>
  [
    ...new Set([
      ...changes.map((change) => change.repo.name),
      ...(picked === '' ? [] : [picked]),
    ]),
  ].sort((a, b) => a.localeCompare(b));
