import type { Anchor } from '@changebook/format';

import type { LogEntry } from '../bundles/log.js';
import { foldFeedback, threadAnswer } from './threads.js';

const owner = { name: 'Owner', kind: 'person' } as const;
const agent = { name: 'claude@box', kind: 'agent' } as const;
const anchor: Anchor = { version: 1, target: 'bundle', snapshot: 'x' };
const at = (minute: number) =>
  `2026-12-14T10:${String(minute).padStart(2, '0')}:00Z`;

const comment = (id: string, draft: boolean, session?: string): LogEntry => ({
  type: 'comment',
  id: `e_${id}`,
  comment: id,
  at: at(1),
  author: draft ? owner : agent,
  anchor,
  body: `about ${id}`,
  draft,
  ...(session === undefined ? {} : { session }),
});

const published = (version: number, comment: string): LogEntry => ({
  type: 'version-published',
  id: `e_v${version}`,
  at: at(3),
  author: agent,
  version,
  status: 'in-review',
  addresses: [{ comment, reply: `r_v${version}`, body: 'Done.' }],
});

describe('folding the threads of a bundle', () => {
  it('publishes a session’s drafts with its review and keeps another session’s and deleted ones out', () => {
    const { threads, reviews } = foldFeedback([
      comment('c_aaaaaa', true, 's_one'),
      comment('c_bbbbbb', true, 's_one'),
      comment('c_cccccc', true, 's_two'),
      comment('c_dddddd', true, 's_one'),
      {
        type: 'comment-edited',
        id: 'e_1',
        comment: 'c_bbbbbb',
        at: at(2),
        author: owner,
        body: 'edited',
      },
      {
        type: 'draft-deleted',
        id: 'e_2',
        comment: 'c_dddddd',
        at: at(2),
        author: owner,
      },
      {
        type: 'review',
        id: 'e_3',
        at: at(3),
        author: owner,
        round: 1,
        version: 1,
        verdict: 'request-changes',
        threads: ['c_aaaaaa', 'c_bbbbbb'],
        session: 's_one',
      },
    ]);
    expect([...threads.keys()]).toEqual(['c_aaaaaa', 'c_bbbbbb', 'c_cccccc']);
    expect(threads.get('c_bbbbbb')).toMatchObject({
      draft: false,
      review: 1,
      body: 'edited',
    });
    expect(threads.get('c_bbbbbb')).not.toHaveProperty('session');
    expect(threads.get('c_cccccc')).toMatchObject({
      draft: true,
      session: 's_two',
    });
    expect(reviews.map((r) => [r.round, r.threads])).toEqual([
      [1, ['c_aaaaaa', 'c_bbbbbb']],
    ]);
  });

  it('resolves what a version addresses, and a reopening clears resolvedIn with every answer kept in order', () => {
    const resolved = foldFeedback([
      comment('c_aaaaaa', false),
      published(2, 'c_aaaaaa'),
    ]).threads.get('c_aaaaaa');
    expect(resolved).toMatchObject({ state: 'resolved', resolvedIn: 2 });
    const reopened = foldFeedback([
      comment('c_aaaaaa', false),
      published(2, 'c_aaaaaa'),
      {
        type: 'reopened',
        id: 'e_4',
        comment: 'c_aaaaaa',
        reply: 'r_2',
        at: at(4),
        author: owner,
        body: 'Not quite.',
      },
    ]).threads.get('c_aaaaaa');
    expect(reopened?.state).toBe('open');
    expect(reopened).not.toHaveProperty('resolvedIn');
    expect(
      reopened?.replies.map((r) => [
        r.id,
        r.kind,
        r.body,
        r.author.kind,
        r.version,
      ]),
    ).toEqual([
      ['r_v2', 'resolved', 'Done.', 'agent', 2],
      ['r_2', 'reopened', 'Not quite.', 'person', undefined],
    ]);
  });

  it('keeps a pick, applies edits of its note and of its choice, and answers it', () => {
    const options = [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ];
    const edit = (n: number, change: object): LogEntry =>
      ({
        type: 'comment-edited',
        id: `e_edit${n}`,
        comment: 'c_aaaaaa',
        at: at(2),
        author: owner,
        ...change,
      }) as LogEntry;
    const { threads } = foldFeedback([
      {
        ...comment('c_aaaaaa', true, 's_one'),
        anchor: { ...anchor, options },
        body: '',
        choice: { option: 'yes', label: 'Yes' },
      } as LogEntry,
      edit(1, { choice: { option: 'no', label: 'No' } }),
      edit(2, { body: 'Warnings are enough.' }),
    ]);
    const thread = threads.get('c_aaaaaa');
    expect(thread).toMatchObject({
      body: 'Warnings are enough.',
      choice: { option: 'no', label: 'No' },
    });
    expect(
      thread && threadAnswer(thread, 1, { result: 'same', target: 'bundle' }),
    ).toMatchObject({
      anchor: { options },
      choice: { option: 'no', label: 'No' },
    });
    expect(
      foldFeedback([comment('c_bbbbbb', false)]).threads.get('c_bbbbbb'),
    ).not.toHaveProperty('choice');
  });
});
