import { filesFromTexts, indexBundle } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { versionOf } from '../../data/mock/mock-data';
import { targetLabel } from './labels';
import { dockLinesOf, pinTargetOf, spanRange } from './lines';
import { pinGroupsOf, threadNumbers } from './pins';
import { canSend } from './review-dialog.component';
import { placementNote } from './thread-words';

const thread = (
  id: string,
  target: string,
  extra: Partial<Thread> = {},
): Thread => ({
  id,
  anchor: { version: 1, target, snapshot: 'was' },
  author: { name: 'Owner', kind: 'person' },
  body: 'b',
  createdAt: '2026-12-14T10:00:00Z',
  draft: false,
  state: 'open',
  replies: [],
  placement: { version: 1, result: 'same', target },
  ...extra,
});

describe('comment targets', () => {
  it.each([
    [
      'patch:src/guard.ts#L12',
      'patch:src/guard.ts#L14',
      'patch:src/guard.ts#L12-L14',
    ],
    [
      'patch:src/guard.ts#L14',
      'patch:src/guard.ts#L12',
      'patch:src/guard.ts#L12-L14',
    ],
    [
      'patch:src/guard.ts#old-L3',
      'patch:src/guard.ts#old-L5',
      'patch:src/guard.ts#old-L3-L5',
    ],
    ['patch:src/guard.ts#L12', 'patch:src/guard.ts#old-L13', undefined],
    ['patch:src/guard.ts#L12', 'patch:src/other.ts#L14', undefined],
    ['patch:src/guard.ts#L12', 'code:src/guard.ts#L14', undefined],
  ])('a drag from %s to %s picks %s', (from, to, range) => {
    expect(spanRange(from, to)).toBe(range);
  });

  it('pins and docks a range under its last line, and leaves out outdated and resolved threads', () => {
    expect(pinTargetOf('patch:src/a.ts#L4-L8')).toBe('patch:src/a.ts#L8');
    expect(pinTargetOf('walk:intro/1')).toBe('walk:intro/1');
    const threads = [
      thread('c_aaaaaaaaaa', 'patch:src/a.ts#L4-L8'),
      thread('c_bbbbbbbbbb', 'patch:src/a.ts#L10', { state: 'resolved' }),
      thread('c_cccccccccc', 'patch:src/a.ts#L12', {
        placement: { version: 2, result: 'outdated' },
      }),
      thread('c_dddddddddd', 'patch:src/b.ts#L1'),
    ];
    expect([...dockLinesOf(threads, 'src/a.ts')]).toEqual([
      'patch:src/a.ts#L8',
    ]);
    expect([...dockLinesOf(threads, 'src/a.ts', true)]).toEqual([
      'patch:src/a.ts#L8',
      'patch:src/a.ts#L10',
    ]);
  });

  it('groups the threads of one place into one pin: open wins over drafts, drafts over resolved', () => {
    const threads = [
      thread('c_aaaaaaaaaa', 'walk:intro/1', { draft: true }),
      thread('c_bbbbbbbbbb', 'walk:intro/2', { state: 'resolved' }),
      thread('c_cccccccccc', 'walk:intro/1'),
      thread('c_dddddddddd', 'walk:intro/3', { draft: true }),
    ];
    const groups = pinGroupsOf(threads, threadNumbers(threads));
    expect(
      [...groups.values()].map((g) => [
        g.ref,
        g.number,
        g.threads.length,
        g.tone,
      ]),
    ).toEqual([
      ['walk:intro/1', 1, 2, 'open'],
      ['walk:intro/2', 2, 1, 'done'],
      ['walk:intro/3', 4, 1, 'draft'],
    ]);
  });

  it.each([
    ['patch:src/greet.ts#L4-L8', 'Lines 4–8 · greet.ts'],
    ['patch:src/greet.ts#old-L1', 'Line 1 (old) · greet.ts'],
    ['patch:src/greet.ts', 'File · greet.ts'],
    ['walk:intro/1', '¶ 1 · Intro'],
    [
      'walk:then-the-command-line-passes-it-on/1',
      'Diagram · Then the command line passe…',
    ],
    ['walk:then-the-command-line-passes-it-on/1/greet', "Node 'greet name'"],
    ['spec:greeting#greet-by-name', "Requirement 'Greet by name'"],
    ['bundle', 'The change'],
  ])('labels %s as "%s"', (ref, label) => {
    expect(targetLabel(ref, versionOf('hello-bundle-v2').index)).toBe(label);
  });

  describe('rows and the parts of diagrams (add-rows-and-diagram-parts D11)', () => {
    const { index } = indexBundle(
      filesFromTexts({
        'walkthrough.md': `# The change

## What the server refuses

Text.

| Case | Answer |
| ---- | ------ |
| Unknown passkey | 404 |
| \`old\` challenge | 410 |
| Counter went down | 403 |
|  | no name |
| A first cell much longer than a label | 1 |

## The browser signs

\`\`\`mermaid
sequenceDiagram
  participant P as login page
  participant A as API
  P->>A: signature
  A->>P:
  Note over A: checks the counter
  P->>A: a message much longer than a label
\`\`\`

\`\`\`mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : places
\`\`\`
`,
        'openspec/design.md': `# Design

## Context

| Case | Answer |
| ---- | ------ |
| One | 1 |
`,
        'openspec/specs/auth/spec.md': `## ADDED Requirements

### Requirement: Log in

It SHALL work.

#### Scenario: Wrong key

- **WHEN** x

| Case | Answer |
| ---- | ------ |
| Two | 2 |
`,
      }),
    );

    it.each([
      [
        'walk:what-the-server-refuses/2~r3',
        "Row 3 'Counter went down' · What the server refuses",
        'Row 3 · what-the-server-refuses',
      ],
      [
        'walk:what-the-server-refuses/2~r2',
        "Row 2 'old challenge' · What the server refuses",
        'Row 2 · what-the-server-refuses',
      ],
      [
        'walk:what-the-server-refuses/2~r4',
        'Row 4 · What the server refuses',
        'Row 4 · what-the-server-refuses',
      ],
      [
        'walk:what-the-server-refuses/2~r5',
        "Row 5 'A first cell much longer th…' · What the server refuses",
        'Row 5 · what-the-server-refuses',
      ],
      [
        'openspec:design#context~r1',
        "Row 1 'One' · Context",
        'Row 1 · openspec:design#context',
      ],
      [
        'spec:auth#log-in/wrong-key~r1',
        "Row 1 'Two' · Scenario 'Wrong key'",
        'Row 1 · spec:auth#log-in/wrong-key',
      ],
      ['walk:the-browser-signs/1~m1', "Message 1 'signature'", 'Message 1'],
      [
        'walk:the-browser-signs/1~m2',
        'Message 2, API → login page',
        'Message 2',
      ],
      [
        'walk:the-browser-signs/1~m3',
        "Message 3 'a message much longer than…'",
        'Message 3',
      ],
      ['walk:the-browser-signs/1~n1', "Note 1 'checks the counter'", 'Note 1'],
      ['walk:the-browser-signs/1/A', "Participant 'API'", "Node 'A'"],
      [
        'walk:the-browser-signs/2/CUSTOMER',
        "Entity 'CUSTOMER'",
        "Node 'CUSTOMER'",
      ],
    ])('labels %s as "%s", without an index "%s"', (ref, label, bare) => {
      expect(targetLabel(ref, index)).toBe(label);
      expect(targetLabel(ref)).toBe(bare);
    });

    it('labels a row that this version does not have by its number', () => {
      expect(targetLabel('walk:what-the-server-refuses/2~r9', index)).toBe(
        'Row 9 · What the server refuses',
      );
      expect(targetLabel('walk:the-browser-signs/1~m9', index)).toBe(
        'Message 9',
      );
    });
  });

  it.each([
    [{ version: 1, result: 'same' as const }, null],
    [{ version: 2, result: 'same' as const }, 'From v1'],
    [
      { version: 2, result: 'moved' as const },
      'Moved from line 10 · a.ts in v1',
    ],
    [{ version: 2, result: 'changed' as const }, 'Changed since v1'],
    [
      { version: 2, result: 'outdated' as const },
      'Outdated: its place is gone in v2',
    ],
  ])('says where a thread of v1 sits in %o', (placement, text) => {
    const note = placementNote(
      thread('c_aaaaaaaaaa', 'patch:src/a.ts#L10', { placement }),
    );
    expect(note?.text ?? null).toBe(text);
    expect(note?.was ?? false).toBe(placement.result === 'changed');
    expect(note?.showMade ?? false).toBe(placement.result === 'outdated');
  });

  it('sends an approval without anything, other verdicts only with a draft or a text', () => {
    expect(canSend('approve', 0, '')).toBe(true);
    expect(canSend('request-changes', 0, ' ')).toBe(false);
    expect(canSend('comment', 0, 'see above')).toBe(true);
    expect(canSend('request-changes', 2, '')).toBe(true);
  });
});
