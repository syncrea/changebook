import {
  classifyLink,
  formatReference,
  parseReference,
  parseTarget,
  type Reference,
} from './parse.js';

describe('parseReference', () => {
  it.each<[string, Reference]>([
    ['patch:src/a.ts', { kind: 'patch', path: 'src/a.ts' }],
    [
      'patch:src/a%20b.ts#L10-L24',
      {
        kind: 'patch',
        path: 'src/a b.ts',
        lines: { side: 'new', first: 10, last: 24 },
      },
    ],
    [
      'patch:src/a.ts#old-L5-L8',
      {
        kind: 'patch',
        path: 'src/a.ts',
        lines: { side: 'old', first: 5, last: 8 },
      },
    ],
    ['patch:src/a.ts#hunk-2', { kind: 'patch', path: 'src/a.ts', hunk: 2 }],
    [
      'code:src/a.ts#L10-L24',
      {
        kind: 'code',
        path: 'src/a.ts',
        lines: { side: 'new', first: 10, last: 24 },
      },
    ],
    [
      'code:src/a.ts#old-L10',
      {
        kind: 'code',
        path: 'src/a.ts',
        lines: { side: 'old', first: 10, last: 10 },
      },
    ],
    ['spec:auth', { kind: 'spec', capability: 'auth' }],
    [
      'spec:auth#log-in-with-a-passkey',
      {
        kind: 'spec',
        capability: 'auth',
        requirement: 'log-in-with-a-passkey',
      },
    ],
    [
      'spec:auth#log-in-with-a-passkey/wrong-key',
      {
        kind: 'spec',
        capability: 'auth',
        requirement: 'log-in-with-a-passkey',
        scenario: 'wrong-key',
      },
    ],
    [
      'openspec:design#d3',
      { kind: 'openspec', document: 'design', anchor: 'd3' },
    ],
    [
      'openspec:tasks#2.3',
      { kind: 'openspec', document: 'tasks', anchor: '2.3' },
    ],
    ['walk:the-guard-checks-it', { kind: 'walk', step: 'the-guard-checks-it' }],
    [
      'walk:the-guard-checks-it/3',
      { kind: 'walk', step: 'the-guard-checks-it', block: 3 },
    ],
    [
      'walk:the-guard-checks-it/2/api',
      { kind: 'walk', step: 'the-guard-checks-it', block: 2, node: 'api' },
    ],
    ['asset:login.png', { kind: 'asset', path: 'login.png' }],
    [
      'patch:sp%C3%A4ce%23%3F%28x%29.ts',
      { kind: 'patch', path: 'späce#?(x).ts' },
    ],
  ])('%s', (text, expected) => {
    const parsed = parseReference(text);
    expect(parsed).toEqual({ ok: true, value: expected });
  });

  it.each([
    ['code:src/a.ts#L24-L10', 'first line after last'],
    ['patch:src/a.ts#L0', 'is not a line range'],
    ['patch:src/../etc/passwd', '".." segment'],
    ['patch:/etc/passwd', '".." segment'],
    ['patch:src/a%zz.ts', 'percent-encoding'],
    ['walk:Step', 'expected walk:'],
    ['walk:step/02', 'number from 1'],
    ['openspec:readme', 'one of proposal'],
    ['spec:auth#Log-In', 'slugs'],
    ['javascript:alert(1)', 'not a reference'],
  ])('refuses %s (%s)', (text, reason) => {
    const parsed = parseReference(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe('bad-reference');
      expect(parsed.error.reason).toContain(reason);
    }
  });

  it('round-trips every reference through its canonical form', () => {
    for (const text of [
      'patch:src/a%20b.ts#L10-L24',
      'code:src/a.ts#old-L10',
      'spec:a#b/c',
      'openspec:tasks#2.3',
      'walk:s/2/api',
      'asset:a%28b%29.png',
      'patch:x.ts#hunk-1',
    ]) {
      const parsed = parseReference(text);
      expect(parsed.ok && formatReference(parsed.value)).toBe(text);
    }
    const single = parseReference('patch:a.ts#L5-L5');
    expect(single.ok && formatReference(single.value)).toBe('patch:a.ts#L5');
  });

  it('reads bundle as the target of the change as a whole', () => {
    expect(parseTarget('bundle')).toEqual({
      ok: true,
      value: { kind: 'bundle' },
    });
  });
});

describe('item paths (add-list-items-and-quick-decisions D1)', () => {
  it.each<[string, Reference]>([
    [
      'walk:the-guard/2~3',
      { kind: 'walk', step: 'the-guard', block: 2, item: [3] },
    ],
    [
      'walk:the-guard/2~3.1',
      { kind: 'walk', step: 'the-guard', block: 2, item: [3, 1] },
    ],
    [
      'openspec:design#open-questions~2',
      {
        kind: 'openspec',
        document: 'design',
        anchor: 'open-questions',
        item: [2],
      },
    ],
    [
      'openspec:proposal~1',
      { kind: 'openspec', document: 'proposal', item: [1] },
    ],
    [
      'openspec:tasks#2.3~1',
      { kind: 'openspec', document: 'tasks', anchor: '2.3', item: [1] },
    ],
    [
      'spec:greeting#greet-by-name~2',
      {
        kind: 'spec',
        capability: 'greeting',
        requirement: 'greet-by-name',
        item: [2],
      },
    ],
    [
      'spec:greeting#greet-by-name/no-name~2',
      {
        kind: 'spec',
        capability: 'greeting',
        requirement: 'greet-by-name',
        scenario: 'no-name',
        item: [2],
      },
    ],
  ])('parses %s and writes it back', (text, reference) => {
    expect(parseReference(text)).toEqual({ ok: true, value: reference });
    expect(formatReference(reference)).toBe(text);
  });

  it('parses a nested item and formats it again', () => {
    const parsed = parseReference('openspec:design#open-questions~3.1');
    expect(parsed).toEqual({
      ok: true,
      value: {
        kind: 'openspec',
        document: 'design',
        anchor: 'open-questions',
        item: [3, 1],
      },
    });
    expect(parsed.ok && formatReference(parsed.value)).toBe(
      'openspec:design#open-questions~3.1',
    );
  });

  it.each([
    ['walk:the-guard~2', 'items follow a block'],
    ['walk:s/2/api~1', 'items follow a block'],
    ['patch:src/a.ts~1', 'items follow a block'],
    ['code:src/a.ts#L1~1', 'items follow a block'],
    ['asset:a.png~2', 'items follow a block'],
    ['spec:greeting~1', 'items follow a block'],
    ['walk:s/2~0', 'an item is ~<n>'],
    ['openspec:design#d1~a', 'an item is ~<n>'],
    ['openspec:design~1.2.3.4.5.6.7', 'at most 6 levels'],
  ])('refuses %s (%s)', (text, reason) => {
    const parsed = parseReference(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe('bad-reference');
      expect(parsed.error.reason).toContain(reason);
    }
  });

  it('keeps a path that only looks like an item path, encoded', () => {
    const parsed = parseReference('patch:src/backup%7E1');
    expect(parsed).toEqual({
      ok: true,
      value: { kind: 'patch', path: 'src/backup~1' },
    });
    expect(parsed.ok && formatReference(parsed.value)).toBe(
      'patch:src/backup%7E1',
    );
    expect(parseReference('patch:src/a~b.ts')).toEqual({
      ok: true,
      value: { kind: 'patch', path: 'src/a~b.ts' },
    });
  });
});

describe('classifyLink', () => {
  it.each([
    ['https://example.org/x', 'external'],
    ['HTTP://example.org', 'external'],
    ['mailto:someone@example.org', 'external'],
    ['patch:src/a.ts', 'reference'],
    ['javascript:alert(1)', 'unsafe'],
    ['data:text/html,x', 'unsafe'],
    ['file:///etc/passwd', 'unsafe'],
    ['../other.md', 'unsafe'],
    ['#heading', 'unsafe'],
  ])('%s is %s', (destination, kind) => {
    expect(classifyLink(destination)).toBe(kind);
  });
});
