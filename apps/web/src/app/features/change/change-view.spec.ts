import type { BundleDetail } from '@changebook/format/contract';

import { versionOf } from '../../data/mock/mock-data';
import {
  commentLabel,
  tabItems,
  versionItems,
  workColumns,
} from './change-view';
import { clampPaneWidth, storedPaneWidth } from './pane-width';

const detail = {
  latestVersion: 3,
  versions: [1, 2, 3].map((version) => ({
    version,
    publishedAt: '2026-12-14T10:00:00Z',
    publisher: 'claude@box',
    title: 'Greet',
    ...(version > 1 ? { versionNote: `Note ${version}\nmore` } : {}),
    addresses: [],
    base: 'a',
    head: 'b',
    files: 1,
    additions: 1,
    deletions: 0,
    warnings: 0,
  })),
  reviews: [
    {
      round: 1,
      version: 1,
      verdict: 'request-changes',
      author: { name: 'Owner', kind: 'person' },
      createdAt: '2026-12-14T10:00:00Z',
      threads: [],
    },
    {
      round: 2,
      version: 3,
      verdict: 'approve',
      author: { name: 'Owner', kind: 'person' },
      createdAt: '2026-12-14T10:00:00Z',
      threads: [],
    },
  ],
} as unknown as BundleDetail;

describe('the change view', () => {
  it('names the Comment toggle with the drafts in the feedback', () => {
    expect(commentLabel(0)).toBe('Comment');
    expect(commentLabel(1)).toBe('Comment, 1 draft in your feedback');
    expect(commentLabel(3)).toBe('Comment, 3 drafts in your feedback');
  });

  it('lists versions newest first with the outcome of their last review and the first line of the note', () => {
    const items = versionItems(detail);
    expect(items.map((i) => [i.version, i.tag, i.note])).toEqual([
      [3, 'Latest · approved', 'Note 3'],
      [2, 'Earlier', 'Note 2'],
      [1, 'Changes requested', 'Greet'],
    ]);
  });

  it('tags plan versions "Plan", an approved one "Plan approved"', () => {
    const planned = {
      ...detail,
      latestVersion: 3,
      versions: detail.versions.map((v) => ({
        ...v,
        phase: v.version === 3 ? 'build' : 'plan',
      })),
      reviews: [
        { ...detail.reviews[0], version: 1, verdict: 'request-changes' },
        { ...detail.reviews[0], round: 2, version: 2, verdict: 'approve' },
      ],
    } as unknown as BundleDetail;
    expect(versionItems(planned).map((i) => [i.version, i.tag])).toEqual([
      [3, 'Latest'],
      [2, 'Plan approved'],
      [1, 'Plan · changes requested'],
    ]);
    const onlyPlan = {
      ...planned,
      latestVersion: 1,
      versions: [planned.versions[0]],
      reviews: [],
    } as unknown as BundleDetail;
    expect(versionItems(onlyPlan).map((i) => i.tag)).toEqual(['Latest · plan']);
  });

  it('shows the Spec tab only with an OpenSpec change, and counts files and open threads', () => {
    const index = versionOf('hello-bundle').index;
    expect(tabItems(index, 2).map((t) => [t.tab, t.count])).toEqual([
      ['walkthrough', null],
      ['changes', '1'],
      ['spec', null],
      ['feedback', '2'],
    ]);
    expect(
      tabItems({ ...index, openspec: undefined }, 0).map((t) => t.tab),
    ).not.toContain('spec');
  });

  it('keeps the story column when the pane opens and gives the pane at least its dragged width', () => {
    const closed = workColumns('walkthrough', false, null);
    const open = workColumns('walkthrough', true, null);
    expect(open).toEqual(closed);
    expect(workColumns('walkthrough', true, 600).wide).toContain(
      'minmax(600px, 1fr)',
    );
    expect(workColumns('changes', false, null).wide).toBe('minmax(0, 1fr)');
  });

  it('keeps a dragged pane between its narrowest and what leaves the story room', () => {
    expect(clampPaneWidth(100, 1440)).toBe(360);
    expect(clampPaneWidth(2000, 1440)).toBe(1440 - 156 - 480);
    expect(clampPaneWidth(Number.NaN, 1440)).toBeNull();
    expect([
      storedPaneWidth('500'),
      storedPaneWidth('12'),
      storedPaneWidth('x'),
      storedPaneWidth(null),
    ]).toEqual([500, null, null, null]);
  });
});
