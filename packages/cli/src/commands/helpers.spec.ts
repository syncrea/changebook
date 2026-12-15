import { indexBundle, type Review, type Thread } from '@changebook/format';
import { loadExample } from '@changebook/format/testing';

import { CliFailure } from '../lib/context.js';
import { openSpecFiles } from './add-openspec.js';
import { reviewsToShow } from './comments.js';
import { idFromBranch, proposalTitle, taskGroups } from './init.js';
import { prepareRecord } from './publish.js';
import { selectTargets, targetsWithText } from './refs.js';
import { withAddress } from './threads.js';

describe('init', () => {
  it.each([
    ['feat/passkey-login', 'passkey-login'],
    ['Gion/Ärger mit Umlauten', 'gion-arger-mit-umlauten'],
    [`fix/${'x'.repeat(70)}-y`, 'x'.repeat(64)],
  ])('names a bundle after the branch %s', (branch, id) => {
    expect(idFromBranch(branch)).toBe(id);
  });

  it('takes the proposal title and the task groups as steps', () => {
    expect(proposalTitle('# Proposal: greet someone by name\n\n## Why\n')).toBe(
      'greet someone by name',
    );
    expect(proposalTitle('no heading')).toBeUndefined();
    expect(
      taskGroups(
        '# Tasks\n\n## 1. The option\n- [ ] 1.1 x\n\n## 2.3 Server commands\n',
      ),
    ).toEqual(['The option', 'Server commands']);
  });
});

describe('add-openspec', () => {
  it('copies the documents and delta specs and leaves everything else out', () => {
    expect(
      openSpecFiles([
        '.openspec.yaml',
        'design.md',
        'notes/x.md',
        'proposal.md',
        'specs/a/spec.md',
        'specs/a/extra.md',
        'tasks.md',
      ]),
    ).toEqual({
      copied: ['design.md', 'proposal.md', 'specs/a/spec.md', 'tasks.md'],
      left: ['.openspec.yaml', 'notes/x.md', 'specs/a/extra.md'],
    });
  });
});

describe('refs', () => {
  const targets = targetsWithText(indexBundle(loadExample('hello-bundle')));
  it('lists runs of deleted lines only with --old', () => {
    const refs = (old: boolean) =>
      selectTargets(targets, 'patch', { file: 'src/greet.ts', old }).map(
        (t) => t.ref,
      );
    expect(refs(false)).toEqual([
      'patch:src/greet.ts',
      'patch:src/greet.ts#hunk-1',
      'patch:src/greet.ts#L1-L2',
      'patch:src/greet.ts#L4-L7',
    ]);
    expect(refs(true)).toContain('patch:src/greet.ts#old-L3-L4');
  });
});

describe('address', () => {
  it('replaces an earlier answer to the same thread', () => {
    expect(
      withAddress(
        [
          { comment: 'c_aaaaaa', reply: 'old' },
          { comment: 'c_bbbbbb', reply: 'other' },
        ],
        'c_aaaaaa',
        'new',
      ),
    ).toEqual([
      { comment: 'c_bbbbbb', reply: 'other' },
      { comment: 'c_aaaaaa', reply: 'new' },
    ]);
  });
});

describe('publish', () => {
  const now = new Date('2026-12-14T10:00:00.123Z');
  it('requires a note from version 2 on with exit 2, and drops a stale note of version 1', () => {
    expect(() =>
      prepareRecord({ version: 1 }, 2, undefined, false, now),
    ).toThrow(CliFailure);
    expect(
      prepareRecord(
        { version: 1, versionNote: 'x', status: 'in-review' },
        1,
        undefined,
        true,
        now,
      ),
    ).toEqual({
      version: 1,
      status: 'draft',
      createdAt: '2026-12-14T10:00:00Z',
    });
  });
});

describe('comments', () => {
  const review = (
    round: number,
    createdAt: string,
    threads: readonly string[] = [],
  ): Review => ({
    round,
    version: 1,
    verdict: 'approve',
    body: 'Terms are fine.',
    author: { name: 'Owner', kind: 'person' },
    createdAt,
    threads: [...threads],
  });
  const listed = (id: string): Thread => ({ id }) as unknown as Thread;
  const reviews = [
    review(1, '2026-01-01T10:00:00Z', ['c_aaaaaaaaaa']),
    review(2, '2026-01-02T10:00:00Z'),
    review(3, '2026-01-03T10:00:00Z'),
  ];

  it('shows the reviews since the latest version, an approve without threads too', () => {
    expect(
      reviewsToShow(reviews, '2026-01-02T12:00:00Z', [], 'open').map(
        (r) => r.round,
      ),
    ).toEqual([3]);
    expect(
      reviewsToShow(reviews, '2026-01-03T10:00:00Z', [], 'open').map(
        (r) => r.round,
      ),
    ).toEqual([3]);
  });

  it('keeps an earlier review while one of its threads is listed, and every review with --state all', () => {
    expect(
      reviewsToShow(
        reviews,
        '2026-01-02T12:00:00Z',
        [listed('c_aaaaaaaaaa')],
        'open',
      ).map((r) => r.round),
    ).toEqual([1, 3]);
    expect(
      reviewsToShow(reviews, '2026-01-04T00:00:00Z', [], 'all'),
    ).toHaveLength(3);
    expect(reviewsToShow(reviews, undefined, [], 'open')).toHaveLength(3);
  });
});
