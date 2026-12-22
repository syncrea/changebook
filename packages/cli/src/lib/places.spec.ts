import { indexBundle, type Thread } from '@changebook/format';
import { buildBundle, loadExample } from '@changebook/format/testing';

import {
  decisionOf,
  formatThread,
  placeOf,
  threadPlace,
  versionsToIndex,
} from './places.js';

const { index } = indexBundle(loadExample('hello-bundle'));

const thread = (
  anchorTarget: string,
  placement: Thread['placement'],
  extra: Partial<Thread> = {},
): Thread => ({
  id: 'c_abcdef12',
  anchor: {
    version: 1,
    target: anchorTarget,
    snapshot: 'old text\nsecond line',
  },
  author: { name: 'Owner', kind: 'person' },
  body: 'Why?',
  createdAt: '2026-12-14T10:00:00Z',
  draft: false,
  state: 'open',
  replies: [],
  placement,
  ...extra,
});

describe('placeOf', () => {
  it.each([
    ['patch:src/guard.ts#L12-L13', 'src/guard.ts:12-13'],
    ['patch:src/guard.ts#old-L5', 'src/guard.ts:5 (old side)'],
    ['patch:src/guard.ts#hunk-2', 'src/guard.ts hunk 2'],
    ['patch:src/guard.ts', 'src/guard.ts (diff)'],
    ['code:src/a%20b.ts#L3-L4', 'src/a b.ts:3-4'],
    ['bundle', 'the change as a whole'],
    [
      'walk:then-the-command-line-passes-it-on/1/main',
      'walkthrough step "Then the command line passes it on", diagram 1, node main',
    ],
    [
      'walk:first-the-greeting-takes-a-name/1',
      'walkthrough step "First the greeting takes a name", paragraph 1',
    ],
    ['walk:intro', 'walkthrough step "intro"'],
    [
      'spec:greeting#greet-by-name',
      "spec greeting / Requirement 'Greet by name'",
    ],
    ['openspec:design#d1', 'D1 A missing value falls back'],
    ['openspec:design#open-questions~1', 'design "Open Questions", item 1'],
    ['openspec:proposal#what-changes~1', 'proposal "What Changes", item 1'],
    [
      'walk:then-the-command-line-passes-it-on/2~1.2',
      'walkthrough step "Then the command line passes it on", paragraph 2, item 1.2',
    ],
    [
      'spec:greeting#greet-by-name/no-name~2',
      "spec greeting / Scenario 'No name', step 2",
    ],
    [
      'spec:greeting#greet-by-name~2',
      "spec greeting / Requirement 'Greet by name', item 2",
    ],
    ['not a reference', 'not a reference'],
  ])('names %s as %s', (target, place) => {
    expect(placeOf(target, index)).toBe(place);
  });

  it('falls back to the slugs without an index', () => {
    expect(placeOf('walk:some-step/3')).toBe(
      'walkthrough step "some-step", block 3',
    );
    expect(placeOf('spec:auth#log-in')).toBe('spec auth / log-in');
  });

  it.each([
    ['openspec:tasks#2.3~1', 'task 2.3, item 1'],
    ['openspec:proposal~1', 'proposal, item 1'],
    ['openspec:design#open-questions~3', 'design "open-questions", item 3'],
    ['walk:the-guard/2~3', 'walkthrough step "the-guard", block 2, item 3'],
    ['spec:auth#log-in/no-name~2.1', 'spec auth / log-in / no-name, step 2.1'],
  ])('names the item %s as %s without an index', (target, place) => {
    expect(placeOf(target)).toBe(place);
  });
});

/** A story with two tables and the diagrams whose parts are places (add-rows-and-diagram-parts D11). */
const PARTS_WALK = `# T

## What the server refuses

| Header | Known |
| ------ | ----- |
| none   | yes   |

| Case              | Answer |
| ----------------- | ------ |
| Unknown passkey   | 404    |
| Old challenge     | 410    |
| Counter went down | 409    |
|                   | 500    |

## The browser signs the challenge

\`\`\`mermaid
sequenceDiagram
  participant P as login page
  participant api as API
  P->>api: name
  api->>store: get
  api-->>P: challenge
  P->>api: signature
  api->>store:
  Note over P,api: only once
\`\`\`

\`\`\`mermaid
erDiagram
  p[Person] {
    string name
  }
  p ||--o{ "Delivery Address" : has
\`\`\`

\`\`\`mermaid
flowchart LR
  main[main reads it] --> greet
\`\`\`
`;
const parts = indexBundle(
  buildBundle({
    files: { 'src/a.ts': { after: 'a\n' } },
    walkthrough: PARTS_WALK,
    extra: {
      'openspec/design.md':
        '# Design\n\n## Context\n\n| Who | What |\n| --- | --- |\n| owner | reads |\n',
      'openspec/tasks.md':
        '# Tasks\n\n- [ ] 2.3 The guard\n\n  | Case | Answer |\n  | ---- | ------ |\n  | gone | 410 |\n',
    },
    json: { openspec: 'x' },
  }),
).index;
const REFUSES = 'walk:what-the-server-refuses';
const SIGNS = 'walk:the-browser-signs-the-challenge';
const SIGNS_PLACE = 'walkthrough step "The browser signs the challenge"';

describe('placeOf a row or a part of a diagram', () => {
  it.each([
    [
      `${REFUSES}/2~r3`,
      'walkthrough step "What the server refuses", table 2, row 3 ("Counter went down")',
    ],
    [
      `${REFUSES}/2~r4`,
      'walkthrough step "What the server refuses", table 2, row 4',
    ],
    ['openspec:design#context~r1', 'design "Context", row 1 ("owner")'],
    ['openspec:tasks#2.3~r1', 'task 2.3, row 1 ("gone")'],
    [
      `${SIGNS}/1~m4`,
      `${SIGNS_PLACE}, diagram 1, message 4 (login page → API: signature)`,
    ],
    [`${SIGNS}/1~m5`, `${SIGNS_PLACE}, diagram 1, message 5 (API → store)`],
    [`${SIGNS}/1~n1`, `${SIGNS_PLACE}, diagram 1, note 1 ("only once")`],
    [`${SIGNS}/1/api`, `${SIGNS_PLACE}, diagram 1, participant API`],
    [`${SIGNS}/2/p`, `${SIGNS_PLACE}, diagram 2, entity Person`],
    [
      `${SIGNS}/2/Delivery%20Address`,
      `${SIGNS_PLACE}, diagram 2, entity Delivery Address`,
    ],
    [`${SIGNS}/3/main`, `${SIGNS_PLACE}, diagram 3, node main`],
  ])('names %s as %s', (target, place) => {
    expect(placeOf(target, parts)).toBe(place);
  });

  it('keeps the number when the index is missing or does not have it', () => {
    expect(placeOf('walk:login/1~m4')).toBe(
      'walkthrough step "login", block 1, message 4',
    );
    expect(placeOf('openspec:tasks#2.3~r1')).toBe('task 2.3, row 1');
    expect(placeOf(`${SIGNS}/1~n9`, parts)).toBe(
      `${SIGNS_PLACE}, diagram 1, note 9`,
    );
  });

  it('words a moved row and an outdated message with their names, each from its own version', () => {
    const later = indexBundle(
      buildBundle({
        version: 2,
        files: { 'src/a.ts': { after: 'a\n' } },
        walkthrough: PARTS_WALK.replace(
          '| Unknown passkey ',
          '| No passkey | 400 |\n| Unknown passkey ',
        ),
      }),
    ).index;
    const indexOf = (version: number) => (version === 1 ? parts : later);
    expect(
      threadPlace(
        thread(`${REFUSES}/2~r3`, {
          version: 2,
          result: 'moved',
          target: `${REFUSES}/2~r4`,
        }),
        indexOf,
      ),
    ).toBe(
      'walkthrough step "What the server refuses", table 2, row 4 ("Counter went down") (moved from walkthrough step "What the server refuses", table 2, row 3 ("Counter went down") in v1)',
    );
    expect(
      threadPlace(
        thread(`${SIGNS}/1~m1`, { version: 2, result: 'outdated' }),
        indexOf,
      ),
    ).toBe(
      `${SIGNS_PLACE}, diagram 1, message 1 (login page → API: name) (outdated since v1)`,
    );
  });
});

describe('threadPlace', () => {
  it.each([
    ['same', 'patch:src/guard.ts#L12-L13', 'src/guard.ts:12-13'],
    [
      'moved',
      'patch:src/guard.ts#L14-L15',
      'src/guard.ts:14-15 (moved from 12-13 in v1)',
    ],
    [
      'changed',
      'patch:src/guard.ts#L12-L13',
      'src/guard.ts:12-13 (changed since v1)',
    ],
    ['outdated', undefined, 'src/guard.ts:12-13 (outdated since v1)'],
  ] as const)('words a %s placement', (result, target, place) => {
    const t = thread('patch:src/guard.ts#L12-L13', {
      version: 2,
      result,
      ...(target === undefined ? {} : { target }),
    });
    expect(threadPlace(t, () => undefined)).toBe(place);
  });

  it('names a move into another file with its whole place', () => {
    const t = thread('patch:src/old.ts#L1', {
      version: 2,
      result: 'moved',
      target: 'patch:src/new.ts#L1',
    });
    expect(threadPlace(t, () => undefined)).toBe(
      'src/new.ts:1 (moved from src/old.ts:1 in v1)',
    );
  });
});

describe('formatThread', () => {
  it('shows the snapshot only when the place changed, and the replies with their versions', () => {
    const replies: Thread['replies'] = [
      {
        id: 'r_1',
        author: { name: 'claude@box', kind: 'agent' },
        body: 'Done.',
        createdAt: '2026-12-14T10:00:00Z',
        kind: 'resolved',
        version: 2,
      },
    ];
    const changed = formatThread(
      thread(
        'bundle',
        { version: 2, result: 'changed', target: 'bundle' },
        { replies },
      ),
      () => undefined,
    );
    expect(changed).toContain('  was (v1):\n    | old text\n    | second line');
    expect(changed).toContain('  claude@box (resolved) in v2:\n    Done.');
    expect(
      formatThread(
        thread('bundle', { version: 1, result: 'same' }),
        () => undefined,
      ),
    ).not.toContain('was (v1)');
  });

  it('asks for the indexes of the versions whose labels it needs, item targets too', () => {
    expect(
      versionsToIndex([
        thread('patch:a.ts#L1', { version: 3, result: 'same' }),
        thread('walk:a/1', { version: 2, result: 'moved', target: 'walk:a/2' }),
        thread('openspec:design#q~1', {
          version: 4,
          result: 'changed',
          target: 'openspec:design#q~2',
        }),
      ]),
    ).toEqual([1, 2, 4]);
  });

  describe('a decision', () => {
    const decision = (
      option: string,
      label: string,
      body = 'Warnings are enough while agents learn the format.',
    ): Thread =>
      thread(
        'openspec:design#open-questions~1',
        { version: 1, result: 'same' },
        {
          id: 'c_7k2qm4xd9a',
          anchor: {
            version: 1,
            target: 'openspec:design#open-questions~1',
            snapshot: 'Should `publish` refuse a bundle without a walkthrough?',
            options: [
              { id: 'yes-refuse-it', label: 'Yes, refuse it' },
              {
                id: 'no-warn-only',
                label: 'No, warn only',
                recommended: true,
              },
            ],
          },
          choice: { option, label },
          body,
        },
      );

    it('prints the question and every option, the pick marked picked and recommended', () => {
      expect(
        formatThread(decision('no-warn-only', 'No, warn only'), () => index),
      ).toBe(
        [
          'c_7k2qm4xd9a  open  design "Open Questions", item 1',
          '  ref: openspec:design#open-questions~1',
          '  decision: Should `publish` refuse a bundle without a walkthrough?',
          '    ( ) Yes, refuse it',
          '    (x) No, warn only   <- picked (recommended)',
          '  Owner:',
          '    Warnings are enough while agents learn the format.',
        ].join('\n'),
      );
    });

    it('marks a recommended option that was not picked with (*), and a pick without a note', () => {
      const text = formatThread(
        decision('yes-refuse-it', 'Yes, refuse it', ''),
        () => index,
      );
      expect(text).toContain(
        '    (x) Yes, refuse it  <- picked\n    (*) No, warn only\n  Owner: (no note)',
      );
    });

    it('answers the decision as data, and nothing for a thread without a choice', () => {
      expect(decisionOf(decision('no-warn-only', 'No, warn only'))).toEqual({
        question: 'Should `publish` refuse a bundle without a walkthrough?',
        options: [
          {
            id: 'yes-refuse-it',
            label: 'Yes, refuse it',
            recommended: false,
            chosen: false,
          },
          {
            id: 'no-warn-only',
            label: 'No, warn only',
            recommended: true,
            chosen: true,
          },
        ],
        chosen: 'no-warn-only',
        recommended: 'no-warn-only',
      });
      expect(
        decisionOf(thread('bundle', { version: 1, result: 'same' })),
      ).toBeUndefined();
    });

    it('asks the text right before the options of a section', () => {
      const t = decision('no-warn-only', 'No, warn only');
      expect(
        decisionOf({
          ...t,
          anchor: {
            ...t.anchor,
            target: 'openspec:design#d3',
            snapshot:
              'D3 The cache\nThe cache could live in memory or on disk.',
          },
        })?.question,
      ).toBe('The cache could live in memory or on disk.');
    });
  });
});
