import { checkBundle } from '../checks/check.js';
import { buildBundle } from '../testing/build-bundle.js';
import { indexBundle } from './build.js';
import { locateReference, NO_PARTS, readTarget } from './resolve.js';
import { INDEX_VERSION } from './types.js';

const TABLE = (...rows: readonly string[]): string =>
  ['| Case | Answer |', '| --- | --- |', ...rows].join('\n');
const WALK = `# T

## What the server refuses

Every refusal has its own answer.

${TABLE('| Unknown passkey | 404 |', '| Too old | 410 |', '| Counter went down | 403 |', '|  | 500 |')}

## Login

\`\`\`mermaid
sequenceDiagram
  participant P as login page
  loop every minute
    P->>A: challenge
  end
  A-->>P: 404
  A-->>P: 404
  P->>A: signature
  A->>P:
  Note over A: keeps it
  click A "walk:login"
\`\`\`

## Data

\`\`\`mermaid
erDiagram
  ORDER ||--|| "Delivery Address" : uses
\`\`\`
`;
const DESIGN = `# Design

${TABLE('| before | 1 |')}

## Context

${TABLE('| a | 1 |', '| b | 2 |', '| c | 3 |')}

- one
- two

${TABLE('| d | 4 |', '| e | 5 |')}
`;
const TASKS = `## 1. Work

- [ ] 1.1 Do it

  ${TABLE('| x | y |').replaceAll('\n', '\n  ')}
`;
const SPEC = `## ADDED Requirements

### Requirement: Greet

${TABLE('| r | 1 |')}

#### Scenario: Hello

- **WHEN** it runs
- **THEN** it answers:

${TABLE('| s | 1 |', '| t | 2 |')}
`;

const files = buildBundle({
  files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
  walkthrough: WALK,
  extra: {
    'openspec/design.md': DESIGN,
    'openspec/tasks.md': TASKS,
    'openspec/specs/greeting/spec.md': SPEC,
  },
  json: { openspec: 'x' },
});
const { index } = indexBundle(files);
const read = (ref: string) => {
  const target = readTarget(index, NO_PARTS, ref);
  if (!target.ok) throw new Error(target.error.reason);
  return target.value;
};
const reasonOf = (ref: string): string => {
  const target = locateReference(index, ref);
  return target.ok ? '' : target.error.reason;
};
const refsOf = (kind: string): readonly string[] =>
  index.targets.filter((t) => t.kind === kind).map((t) => t.ref);

describe('table rows in the index (add-rows-and-diagram-parts D2)', () => {
  it('resolves the third row, named by its first cell', () => {
    expect(read('walk:what-the-server-refuses/2~r3')).toEqual({
      ref: 'walk:what-the-server-refuses/2~r3',
      kind: 'row',
      label:
        "Row 3 'Counter went down' of block 2 of 'What the server refuses'",
      text: 'Counter went down\t403',
    });
    expect(read('walk:what-the-server-refuses/2~r4').label).toBe(
      "Row 4 of block 2 of 'What the server refuses'",
    );
  });

  it('counts on over a list whose items keep their numbers', () => {
    expect(read('openspec:design#context~r4').text).toBe('d\t4');
    expect(read('openspec:design#context~1').text).toBe('one');
    expect(read('openspec:design#context~2').text).toBe('two');
  });

  it('lists every row of every text as a target', () => {
    expect(refsOf('row')).toEqual([
      'openspec:design#design~r1',
      ...[1, 2, 3, 4, 5].map((n) => `openspec:design#context~r${n}`),
      'openspec:tasks#1.1~r1',
      'spec:greeting#greet~r1',
      'spec:greeting#greet/hello~r1',
      'spec:greeting#greet/hello~r2',
      ...[1, 2, 3, 4].map((n) => `walk:what-the-server-refuses/2~r${n}`),
    ]);
  });

  it('says how many rows there are when one is missing', () => {
    expect(reasonOf('walk:what-the-server-refuses/2~r9')).toBe(
      'block 2 of step what-the-server-refuses has 4 rows',
    );
    expect(reasonOf('walk:what-the-server-refuses/1~r1')).toContain(
      'has 0 rows',
    );
    expect(reasonOf('openspec:tasks#1-work~r1')).toBe("'1. Work' has 0 rows");
  });
});

describe('the parts of diagrams in the index (add-rows-and-diagram-parts D3)', () => {
  it('names participants and entities by their kind', () => {
    expect(read('walk:login/1/P')).toMatchObject({
      kind: 'node',
      label: "Participant 'login page'",
      text: 'login page',
    });
    expect(read('walk:login/1/A').label).toBe("Participant 'A'");
    expect(read('walk:data/1/Delivery%20Address')).toMatchObject({
      ref: 'walk:data/1/Delivery%20Address',
      label: "Entity 'Delivery Address'",
    });
    expect(refsOf('node')).toEqual([
      'walk:login/1/P',
      'walk:login/1/A',
      'walk:data/1/ORDER',
      'walk:data/1/Delivery%20Address',
    ]);
  });

  it('resolves messages and notes, two with the same words apart', () => {
    expect(read('walk:login/1~m4')).toEqual({
      ref: 'walk:login/1~m4',
      kind: 'message',
      label: "Message 4 'login page → A: signature' of block 1 of 'Login'",
      text: 'login page → A: signature',
    });
    expect(read('walk:login/1~m5').text).toBe('A → login page');
    expect(read('walk:login/1~m2').text).toBe(read('walk:login/1~m3').text);
    expect(read('walk:login/1~n1')).toMatchObject({
      kind: 'note',
      text: 'keeps it',
    });
    expect(refsOf('message')).toHaveLength(5);
    expect(refsOf('note')).toHaveLength(1);
  });

  it.each([
    ['walk:login/1~m9', 'block 1 of step login has 5 messages'],
    ['walk:login/1~n2', 'block 1 of step login has 1 note'],
    ['walk:data/1~m1', 'is not a sequence diagram: it has no messages'],
    ['walk:login/1/every', 'no participant every in that diagram'],
  ])('says why %s does not resolve', (ref, reason) => {
    expect(reasonOf(ref)).toContain(reason);
  });

  it('still warns about a click line in a sequence diagram', () => {
    expect(checkBundle(files).map((f) => f.code)).toContain(
      'click-not-linkable',
    );
    expect(checkBundle(files).map((f) => f.code)).not.toContain('unknown-node');
  });

  it('is a new version of the index', () => {
    expect(index.indexVersion).toBe(INDEX_VERSION);
    expect(INDEX_VERSION).toBe(5);
  });
});
