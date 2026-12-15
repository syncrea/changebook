import { phaseOf } from '@changebook/format';
import type {
  BundleDetail,
  BundleListQuery,
  BundleSummary,
  VersionInfo,
} from '@changebook/format/contract';

import { isClosed, latestVersion, openThreadCount } from './fold.js';
import type { BundleRecord, VersionRecord } from './store.js';

/** A version as listed in a change's details. */
export const versionInfoOf = ({
  bundle,
  meta,
}: VersionRecord): VersionInfo => ({
  version: bundle.version,
  phase: phaseOf(bundle),
  publishedAt: meta.publishedAt,
  publisher: meta.publisher.name,
  title: bundle.title,
  ...(bundle.versionNote === undefined
    ? {}
    : { versionNote: bundle.versionNote }),
  addresses: (bundle.addresses ?? []).map((a) => a.comment),
  base: bundle.base,
  head: bundle.head,
  files: bundle.files.length,
  additions: bundle.files.reduce((sum, f) => sum + (f.additions ?? 0), 0),
  deletions: bundle.files.reduce((sum, f) => sum + (f.deletions ?? 0), 0),
  warnings: meta.warnings.length,
});

const latestRecord = (record: BundleRecord): VersionRecord => {
  const latest = record.versions.get(latestVersion(record.state));
  if (latest === undefined)
    throw new Error(`${record.id}: the latest version is not loaded`);
  return latest;
};

/** A change as listed: its latest version's texts and phase, and the state of its log. */
export const summaryOf = (record: BundleRecord): BundleSummary => {
  const { bundle, meta } = latestRecord(record);
  const { state } = record;
  return {
    id: record.id,
    title: bundle.title,
    summary: bundle.summary,
    repo: {
      name: bundle.repo.name,
      ...(bundle.repo.branch === undefined
        ? {}
        : { branch: bundle.repo.branch }),
    },
    status: state.status,
    phase: phaseOf(bundle),
    latestVersion: bundle.version,
    author: bundle.author,
    createdAt: state.createdAt ?? meta.publishedAt,
    updatedAt: state.updatedAt ?? meta.publishedAt,
    openThreads: openThreadCount(state),
    ...(state.approvedVersion === undefined
      ? {}
      : { approvedVersion: state.approvedVersion }),
  };
};

/** A change's details: its summary, every version and every review. */
export const detailOf = (record: BundleRecord): BundleDetail => ({
  ...summaryOf(record),
  versions: record.state.versions.flatMap((v) => {
    const version = record.versions.get(v.version);
    return version === undefined ? [] : [versionInfoOf(version)];
  }),
  reviews: [...record.state.reviews],
});

const matches = (summary: BundleSummary, query: BundleListQuery): boolean => {
  const status = query.status ?? 'open';
  if (status === 'open' && isClosed(summary.status)) return false;
  if (status !== 'open' && status !== 'all' && summary.status !== status)
    return false;
  if (query.repo !== undefined && summary.repo.name !== query.repo)
    return false;
  if (query.q !== undefined) {
    const q = query.q.toLocaleLowerCase();
    const text = [summary.id, summary.title, summary.summary]
      .join('\n')
      .toLocaleLowerCase();
    if (!text.includes(q)) return false;
  }
  return true;
};

/** The list of `GET /api/bundles`: filtered (open ones by default), the latest update first. */
export const listBundles = (
  records: readonly BundleRecord[],
  query: BundleListQuery,
): readonly BundleSummary[] =>
  records
    .map(summaryOf)
    .filter((summary) => matches(summary, query))
    .sort((a, b) =>
      a.updatedAt === b.updatedAt
        ? a.id.localeCompare(b.id)
        : a.updatedAt < b.updatedAt
          ? 1
          : -1,
    );
