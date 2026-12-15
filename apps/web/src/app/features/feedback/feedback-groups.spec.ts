import type { Thread } from '@changebook/format/contract';

import { versionOf } from '../../data/mock/mock-data';
import { feedbackGroups } from './feedback-groups';

const thread = (
  id: string,
  target: string,
  extra: Partial<Thread> = {},
): Thread => ({
  id,
  anchor: { version: 1, target, snapshot: '' },
  author: { name: 'Owner', kind: 'person' },
  body: 'b',
  createdAt: '2026-12-14T10:00:00Z',
  draft: false,
  state: 'open',
  replies: [],
  placement: { version: 2, result: 'same', target },
  ...extra,
});

describe('the Feedback list', () => {
  const index = versionOf('hello-bundle-v2').index;
  const threads = [
    thread('c_aaaaaaaaaa', 'patch:src/greet.ts#L2'),
    thread('c_bbbbbbbbbb', 'walk:then-the-command-line-passes-it-on/2'),
    thread('c_cccccccccc', 'walk:first-the-greeting-takes-a-name/3', {
      placement: { version: 2, result: 'outdated' },
    }),
    thread('c_dddddddddd', 'walk:intro/1', { state: 'resolved' }),
    thread('c_eeeeeeeeee', 'bundle', { draft: true }),
  ];

  it('groups by place in the order of the change, outdated threads last, resolved ones on request', () => {
    const titles = (showResolved: boolean): string[] =>
      feedbackGroups(threads, index, showResolved).map(
        (g) => `${g.title}: ${g.items.map((i) => i.where).join(', ')}`,
      );
    expect(titles(false)).toEqual([
      'The change: The change',
      'Step 2 · Then the command line passes it on: ¶ 2 · Then the command line passe…',
      'src/greet.ts: Line 2 · greet.ts',
      'Outdated: ¶ 3 · first-the-greeting-takes-a-name in v1',
    ]);
    expect(titles(true)).toContain('Walkthrough · Intro: ¶ 1 · Intro');
  });
});
