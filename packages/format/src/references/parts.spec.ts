import {
  encodeNode,
  formatReference,
  parseReference,
  type Reference,
} from './parse.js';

const CASES: readonly (readonly [string, Reference])[] = [
  [
    'walk:the-guard/2~r3',
    { kind: 'walk', step: 'the-guard', block: 2, part: { kind: 'row', n: 3 } },
  ],
  [
    'openspec:design#context~r5',
    {
      kind: 'openspec',
      document: 'design',
      anchor: 'context',
      part: { kind: 'row', n: 5 },
    },
  ],
  [
    'openspec:proposal~r1',
    { kind: 'openspec', document: 'proposal', part: { kind: 'row', n: 1 } },
  ],
  [
    'openspec:tasks#2.3~r1',
    {
      kind: 'openspec',
      document: 'tasks',
      anchor: '2.3',
      part: { kind: 'row', n: 1 },
    },
  ],
  [
    'spec:auth#log-in/wrong-key~r2',
    {
      kind: 'spec',
      capability: 'auth',
      requirement: 'log-in',
      scenario: 'wrong-key',
      part: { kind: 'row', n: 2 },
    },
  ],
  ['walk:login/1/api', { kind: 'walk', step: 'login', block: 1, node: 'api' }],
  [
    'walk:login/1~m4',
    { kind: 'walk', step: 'login', block: 1, part: { kind: 'message', n: 4 } },
  ],
  [
    'walk:login/1~n1',
    { kind: 'walk', step: 'login', block: 1, part: { kind: 'note', n: 1 } },
  ],
  [
    'walk:data/1/Delivery%20Address',
    { kind: 'walk', step: 'data', block: 1, node: 'Delivery Address' },
  ],
  [
    'walk:data/1/Größe',
    { kind: 'walk', step: 'data', block: 1, node: 'Größe' },
  ],
  ['patch:notes~r3', { kind: 'patch', path: 'notes~r3' }],
  ['code:a~m1', { kind: 'code', path: 'a~m1' }],
  ['asset:a~n1', { kind: 'asset', path: 'a~n1' }],
];

describe('rows, messages, notes and box ids (add-rows-and-diagram-parts D1, D6)', () => {
  it.each(CASES)('parses and formats %s', (text, reference) => {
    expect(parseReference(text)).toEqual({ ok: true, value: reference });
    expect(formatReference(reference)).toBe(text);
  });

  it.each([
    ['openspec:design#context~m2', 'messages and notes follow a block'],
    ['spec:auth#log-in~n1', 'messages and notes follow a block'],
    ['walk:login~r1', 'table rows follow a block'],
    ['walk:login/1/api~m1', 'messages and notes follow a block'],
    ['spec:auth~r1', 'table rows follow a block'],
    ['walk:login/1~r0', 'a row ~r<n>'],
    ['walk:login/1~x2', 'a row ~r<n>'],
    ['walk:login/1~r3.2', 'a row ~r<n>'],
    ['walk:login/1~3~r2', 'number from 1'],
    ['walk:login/1/', 'the node is empty'],
    ['walk:login/1/%E0%A4', 'broken percent-encoding'],
    ['walk:login/1/a/b', 'expected walk:'],
  ])('refuses %s', (text, reason) => {
    const parsed = parseReference(text);
    expect(parsed).toMatchObject({
      ok: false,
      error: { code: 'bad-reference' },
    });
    if (!parsed.ok) expect(parsed.error.reason).toContain(reason);
  });

  it.each([
    'api',
    'a.b',
    '1',
    'a/b',
    'x~r3',
    '100% (sure) "q"',
    'ü ~#?',
    "it's",
  ])('writes the id %j as one segment and reads it back', (node) => {
    expect(encodeNode(node)).not.toMatch(/[/~#?\s()"%](?![0-9A-F]{2})/);
    const reference = { kind: 'walk', step: 's', block: 1, node } as const;
    expect(parseReference(formatReference(reference))).toEqual({
      ok: true,
      value: reference,
    });
  });
});
