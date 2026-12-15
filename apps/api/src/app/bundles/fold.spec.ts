import type { Anchor } from '@changebook/format';

import {
  addressProblem,
  foldLog,
  latestVersion,
  openThreadCount,
} from './fold.js';
import type { LogEntry } from './log.js';

const agent = { name: 'claude@box', kind: 'agent' } as const;
const owner = { name: 'Owner', kind: 'person' } as const;
let clock = 0;
const at = (): string =>
  new Date(Date.UTC(2026, 11, 14, 10, clock++)).toISOString();
const anchor: Anchor = { version: 1, target: 'bundle', snapshot: 'x' };

const published = (
  version: number,
  status: 'draft' | 'in-review' = 'in-review',
  addresses: string[] = [],
): LogEntry => ({
  id: `e_v${version}`,
  at: at(),
  author: agent,
  type: 'version-published',
  version,
  status,
  addresses: addresses.map((comment) => ({
    comment,
    reply: `r_${comment}`,
    body: 'Done.',
  })),
});
const review = (
  version: number,
  verdict: 'request-changes' | 'approve' | 'comment',
  threads: string[] = [],
): LogEntry => ({
  id: `e_r${version}${verdict}`,
  at: at(),
  author: owner,
  type: 'review',
  round: 1,
  version,
  verdict,
  threads,
});
const status = (s: 'draft' | 'in-review' | 'merged' | 'closed'): LogEntry => ({
  id: `e_s${s}`,
  at: at(),
  author: agent,
  type: 'status',
  status: s,
});
const comment = (id: string, draft: boolean): LogEntry => ({
  id: `e_${id}`,
  at: at(),
  author: draft ? owner : agent,
  type: 'comment',
  comment: id,
  anchor,
  body: 'Why?',
  draft,
  ...(draft ? { session: 's_1' } : {}),
});

describe('folding a bundle log', () => {
  it.each([
    [
      'the first version asks for draft',
      [published(1, 'draft')],
      'draft',
      undefined,
    ],
    [
      'a review requests changes',
      [published(1), review(1, 'request-changes')],
      'changes-requested',
      undefined,
    ],
    [
      'a comment review leaves the status',
      [published(1), review(1, 'comment')],
      'in-review',
      undefined,
    ],
    [
      'an approval names its version',
      [published(1), published(2), review(2, 'approve')],
      'approved',
      2,
    ],
    [
      'a later version after approval',
      [published(1), published(2), review(2, 'approve'), published(3)],
      'in-review',
      2,
    ],
    [
      'merged by hand',
      [published(1), review(1, 'approve'), status('merged')],
      'merged',
      1,
    ],
    [
      'a merged change reopened',
      [published(1), status('merged'), status('in-review')],
      'in-review',
      undefined,
    ],
  ])('%s', (_, entries, expected, approved) => {
    const state = foldLog(entries);
    expect(state.status).toBe(expected);
    expect(state.approvedVersion).toBe(approved);
  });

  it('counts only sent open threads, and versions resolve what they address', () => {
    const state = foldLog([
      published(1),
      comment('c_agent1', false),
      comment('c_draft1', true),
      comment('c_draft2', true),
      {
        id: 'e_del',
        at: at(),
        author: owner,
        type: 'draft-deleted',
        comment: 'c_draft2',
      },
    ]);
    expect(openThreadCount(state)).toBe(1);
    expect(addressProblem(state, ['c_draft1'])).toEqual({
      code: 'unknown-comment',
      comment: 'c_draft1',
    });

    const sent = foldLog([
      ...[published(1), comment('c_agent1', false), comment('c_draft1', true)],
      review(1, 'request-changes', ['c_draft1']),
    ]);
    expect(openThreadCount(sent)).toBe(2);
    expect(addressProblem(sent, ['c_agent1', 'c_draft1'])).toBeUndefined();

    const answered = foldLog([
      published(1),
      comment('c_agent1', false),
      published(2, 'in-review', ['c_agent1']),
    ]);
    expect(openThreadCount(answered)).toBe(0);
    expect(latestVersion(answered)).toBe(2);
    expect(addressProblem(answered, ['c_agent1'])).toEqual({
      code: 'comment-not-open',
      comment: 'c_agent1',
    });
    expect(addressProblem(answered, ['c_nothere'])).toEqual({
      code: 'unknown-comment',
      comment: 'c_nothere',
    });
  });

  it('keeps private drafts out of the update time', () => {
    const first = published(1);
    const state = foldLog([first, comment('c_draft1', true)]);
    expect(state.updatedAt).toBe(first.at);
  });
});
