import type { VersionIndex } from '@changebook/format';
import type { BundleDetail, ReviewVerdict } from '@changebook/format/contract';

import type { ChangeTab } from '../../data/references';
import { shortTime } from '../../shared/time';
import type { TabItem } from './change-bar.component';
import type { VersionItem } from './version-picker.component';

const VERDICT_TAGS: Readonly<
  Record<ReviewVerdict, { readonly tag: string; readonly tagClass: string }>
> = {
  'request-changes': {
    tag: 'Changes requested',
    tagClass: 'text-changes-text',
  },
  approve: { tag: 'Approved', tagClass: 'text-approved-text' },
  comment: { tag: 'Commented', tagClass: 'text-graphite' },
};

/** What a plan version's tag says (add-plan-phase D2): "Plan", "Plan approved", "Plan · changes requested". */
const planTag = (verdict: ReviewVerdict | undefined): string =>
  verdict === 'approve'
    ? 'Plan approved'
    : verdict === undefined
      ? 'Plan'
      : `Plan · ${VERDICT_TAGS[verdict].tag.toLowerCase()}`;

/**
 * The versions for the picker, newest first: the latest marked, each with the verdict of its last review; plan
 * versions tagged "Plan", an approved one "Plan approved" (add-plan-phase D2).
 */
export const versionItems = (detail: BundleDetail): readonly VersionItem[] =>
  [...detail.versions]
    .sort((a, b) => b.version - a.version)
    .map((info) => {
      const review = detail.reviews
        .filter((r) => r.version === info.version)
        .at(-1);
      const latest = info.version === detail.latestVersion;
      const outcome =
        review === undefined ? undefined : VERDICT_TAGS[review.verdict];
      const plan = info.phase === 'plan';
      const own = plan ? planTag(review?.verdict) : outcome?.tag;
      return {
        version: info.version,
        tag: latest
          ? `Latest${own === undefined ? '' : ` · ${own.toLowerCase()}`}`
          : (own ?? 'Earlier'),
        tagClass: latest
          ? 'text-ink'
          : (outcome?.tagClass ?? (plan ? 'text-graphite' : 'text-mist')),
        when: shortTime(info.publishedAt),
        publisher: info.publisher,
        note: (info.versionNote ?? info.title).split('\n')[0] ?? '',
      };
    });

/** The tabs: Spec only when the bundle has an OpenSpec change; counts of files and open threads. */
export const tabItems = (
  index: VersionIndex | null,
  openThreads: number,
): readonly TabItem[] => {
  const files = index?.files.length ?? 0;
  const tabs: TabItem[] = [
    {
      tab: 'walkthrough',
      label: 'Walkthrough',
      icon: 'walkthrough',
      count: null,
      pencil: false,
    },
    {
      tab: 'changes',
      label: 'Changes',
      icon: 'diff',
      count: files > 0 ? String(files) : null,
      pencil: false,
    },
  ];
  if (index?.openspec !== undefined)
    tabs.push({
      tab: 'spec',
      label: 'Spec',
      icon: 'spec',
      count: null,
      pencil: false,
    });
  tabs.push({
    tab: 'feedback',
    label: 'Feedback',
    icon: 'feedback',
    count: openThreads > 0 ? String(openThreads) : null,
    pencil: openThreads > 0,
  });
  return tabs;
};

/** The sticky bar's Comment toggle as a screen reader names it: "Comment", with the drafts in the feedback. */
export const commentLabel = (drafts: number): string =>
  drafts === 0
    ? 'Comment'
    : `Comment, ${drafts === 1 ? '1 draft' : `${drafts} drafts`} in your feedback`;

/** The grid columns of the work area at 1280 px and wider, and below. */
export interface WorkColumns {
  readonly wide: string;
  readonly narrow: string;
}

/**
 * The work area's columns (D3): the walkthrough has the rail, the story at most 660 px and the pane taking the
 * rest (at least its dragged width); the other tabs give their content the width and the pane 45 % (or its
 * dragged width) when open. Below 1280 px the pane floats, so only the rail and the content stay.
 */
export const workColumns = (
  tab: ChangeTab,
  paneOpen: boolean,
  paneWidth: number | null,
): WorkColumns => {
  if (tab === 'walkthrough')
    return {
      wide: `var(--spacing-rail) minmax(0, var(--spacing-story)) minmax(${paneWidth ?? 0}px, 1fr)`,
      narrow: 'var(--spacing-rail) minmax(0, 680px)',
    };
  return {
    wide: paneOpen
      ? `minmax(0, 1fr) ${paneWidth === null ? 'minmax(0, 45%)' : `${paneWidth}px`}`
      : 'minmax(0, 1fr)',
    narrow: 'minmax(0, 1fr)',
  };
};
