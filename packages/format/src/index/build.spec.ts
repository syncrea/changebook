import {
  buildBundle,
  numberedLines,
  PLAN_CONTEXT_FILE,
  planBundle,
} from '../testing/build-bundle.js';
import { loadExample, withFiles, text } from '../testing/examples.js';
import { backlinksOf, indexBundle, versionSource } from './build.js';
import { locateReference, readTarget, targetsOf } from './resolve.js';
import { INDEX_VERSION, type VersionSource } from './types.js';

/** A bundle's skeleton with the parts of all its files. */
const indexed = (files: Parameters<typeof indexBundle>[0]): VersionSource =>
  versionSource(indexBundle(files));
/** Reads a target with its text, every file loaded. */
const readAll = (source: VersionSource, ref: string) =>
  readTarget(source, source.parts, ref);

const example = loadExample('hello-bundle');
const index = indexed(example);
const STEP2 = 'walk:then-the-command-line-passes-it-on';

describe('indexBundle on the example', () => {
  it('resolves its references and back-links as the design describes', () => {
    expect(index.refs.every((use) => use.target !== undefined)).toBe(true);
    expect(index.backlinks['patch:src/greet.ts#L1-L2']).toEqual([
      'walk:first-the-greeting-takes-a-name/1',
      `${STEP2}/1/greet`,
    ]);
    expect(index.backlinks['spec:greeting#greet-by-name']).toEqual([
      'walk:first-the-greeting-takes-a-name/1',
    ]);
  });

  it('lists a click line as made at its node', () => {
    expect(index.refs).toContainEqual(
      expect.objectContaining({
        ref: 'patch:src/greet.ts#L4-L8',
        place: `${STEP2}/1/main`,
        via: 'click',
        line: 15,
      }),
    );
  });

  it('labels a diagram node with its text', () => {
    expect(readAll(index, `${STEP2}/1/main`)).toMatchObject({
      ok: true,
      value: { kind: 'node', label: "Node 'main reads --name'" },
    });
  });

  it('resolves a design decision by its short anchor to its section', () => {
    expect(readAll(index, 'openspec:design#d1')).toMatchObject({
      ok: true,
      value: {
        kind: 'section',
        text: expect.stringContaining('--name without a value'),
      },
    });
  });

  it.each([
    [
      'patch:src/greet.ts#L80-L90',
      'lines 80–90 are not in the diff; use code:src/greet.ts#L80-L90',
    ],
    [
      'patch:src/greet.ts#old-L5-L6',
      'lines 5–6 are not in the diff; use code:src/greet.ts#old-L5-L6',
    ],
    ['code:src/greet.ts#L9', 'src/greet.ts has 8 lines'],
    ['patch:src/none.ts', 'src/none.ts is not in the patch'],
    ['spec:greeting#greet', 'no requirement greet'],
    ['spec:greeting#greet-by-name/ada', 'no scenario ada'],
    ['openspec:tasks#3.1', 'no task 3.1'],
    ['openspec:proposal#nothing', 'no heading nothing'],
    [`${STEP2}/2/main`, 'is not a diagram'],
    [`${STEP2}/1/nope`, 'no node nope'],
    ['walk:missing', 'no step missing'],
    ['asset:a.png', 'no asset a.png'],
  ])('says why %s does not resolve, located or read', (ref, reason) => {
    const located = locateReference(index, ref);
    expect(located).toMatchObject({
      ok: false,
      error: {
        code: 'unresolved-reference',
        reason: expect.stringContaining(reason),
      },
    });
    expect(readAll(index, ref)).toEqual(located);
  });

  it.each([
    ['code:src/greet.ts#L5', "  const index = argv.indexOf('--name');"],
    [
      'code:src/greet.ts#old-L1',
      "export const greet = (): string => 'Hello, world';",
    ],
    [
      'patch:src/greet.ts#old-L1',
      "export const greet = (): string => 'Hello, world';",
    ],
    ['openspec:tasks#1.2', '`main` reads `--name`.'],
  ])('resolves %s to its text', (ref, expected) => {
    expect(readAll(index, ref)).toMatchObject({
      ok: true,
      value: { text: expected },
    });
  });

  it('suggests the closest requirement slugs and paths', () => {
    for (const resolve of [locateReference, readAll]) {
      expect(resolve(index, 'spec:greeting#greet-by-nam')).toMatchObject({
        ok: false,
        error: { suggestions: ['greet-by-name'] },
      });
      expect(resolve(index, 'code:src/greet.tx')).toMatchObject({
        ok: false,
        error: { suggestions: expect.arrayContaining(['src/greet.ts']) },
      });
    }
  });

  it('finds an old path and resolves to the new one', () => {
    const renamed = indexed(
      buildBundle({
        files: {
          'src/b.ts': {
            from: 'src/a.ts',
            before: numberedLines(5),
            after: numberedLines(5).replace('line 3', 'three'),
          },
        },
        walkthrough: '# T\n\n## S\n\n[x](patch:src/a.ts#L3)\n',
      }),
    );
    expect(renamed.refs[0]?.target).toBe('patch:src/b.ts#L3');
  });

  it('keeps the index plain data', () => {
    const { index: skeleton } = indexBundle(example);
    expect(JSON.parse(JSON.stringify(skeleton))).toEqual(skeleton);
  });
});

describe('back-links', () => {
  it('of a diff line are every reference whose range holds it', () => {
    const bundle = buildBundle({
      files: { 'src/guard.ts': { after: numberedLines(30) } },
      walkthrough: [
        '# T',
        '',
        '## Guard',
        '',
        'See [the guard](patch:src/guard.ts#L10-L24).',
        '',
        '```mermaid',
        'flowchart LR',
        '  check[the check] --> done',
        '  click check "patch:src/guard.ts#L12"',
        '```',
        '',
        '## Other',
        '',
        'Not [this](patch:src/guard.ts#L25-L30).',
        '',
      ].join('\n'),
    });
    const guard = indexed(bundle);
    expect(backlinksOf(guard, 'patch:src/guard.ts#L12')).toEqual([
      'walk:guard/1',
      'walk:guard/2/check',
    ]);
    expect(backlinksOf(guard, 'patch:src/guard.ts')).toHaveLength(3);
    expect(backlinksOf(guard, 'walk:guard')).toEqual([]);
  });

  it('of a step hold references to its blocks and nodes', () => {
    const files = withFiles(example, {
      'openspec/design.md': `${text(example, 'openspec/design.md')}\nSee [the diagram](${STEP2}/1/main) and [the step](${STEP2}).\n`,
    });
    expect(backlinksOf(indexed(files), STEP2)).toEqual([
      'openspec:design#open-questions',
    ]);
  });
});

describe('every list item is a target (add-list-items-and-quick-decisions)', () => {
  const DESIGN = `# Design

## Open Questions

- Should publish refuse a bundle without a walkthrough?
  - ( ) Yes, refuse it
  - (*) No, warn only
- Second
- Third
  - Third, nested
- Fourth
`;
  const PROPOSAL = `# Proposal

## What Changes

- one
- two
- three

Between.

- four
- five
`;
  const SPEC = `## ADDED Requirements

### Requirement: Greet by name

Text.

#### Scenario: No name

- **WHEN** \`hello\` runs
- **THEN** it prints \`Hello, world\`
- **AND** it exits with 0
`;
  const items = indexed(
    buildBundle({
      files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
      walkthrough:
        '# T\n\n## The guard\n\nText.\n\n- one\n- two\n- three\n- four\n- five\n',
      extra: {
        'openspec/design.md': DESIGN,
        'openspec/proposal.md': PROPOSAL,
        'openspec/specs/greeting/spec.md': SPEC,
      },
      json: { openspec: 'x' },
    }),
  );

  it('resolves the third open question with its label', () => {
    expect(readAll(items, 'openspec:design#open-questions~3')).toMatchObject({
      ok: true,
      value: {
        kind: 'item',
        label: "Item 3 of 'Open Questions'",
        text: 'Third\nThird, nested',
      },
    });
    expect(readAll(items, 'openspec:design#open-questions~3.1')).toMatchObject({
      ok: true,
      value: { label: "Item 3.1 of 'Open Questions'", text: 'Third, nested' },
    });
  });

  it('lists every item as a target, with the options of a decision', () => {
    const question = items.targets.find(
      (t) => t.ref === 'openspec:design#open-questions~1',
    );
    expect(question).toMatchObject({
      kind: 'item',
      text: 'Should publish refuse a bundle without a walkthrough?',
      options: [
        { id: 'yes-refuse-it', label: 'Yes, refuse it' },
        { id: 'no-warn-only', label: 'No, warn only', recommended: true },
      ],
    });
    expect(
      items.targets
        .filter((t) => t.ref.startsWith('openspec:design#open-questions~'))
        .map((t) => t.ref.split('~')[1]),
    ).toEqual(['1', '2', '3', '3.1', '4']);
    expect(items.indexVersion).toBe(INDEX_VERSION);
  });

  it('counts on through two lists of a section', () => {
    expect(readAll(items, 'openspec:proposal#what-changes~4')).toMatchObject({
      ok: true,
      value: { text: 'four' },
    });
  });

  it("resolves a scenario's steps", () => {
    expect(
      readAll(items, 'spec:greeting#greet-by-name/no-name~3'),
    ).toMatchObject({
      ok: true,
      value: {
        label: "Step 3 of scenario 'No name'",
        text: 'AND it exits with 0',
      },
    });
  });

  it('labels a walkthrough item and says how many items there are', () => {
    expect(readAll(items, 'walk:the-guard/2~2')).toMatchObject({
      ok: true,
      value: { label: "Item 2 of block 2 of 'The guard'", text: 'two' },
    });
    expect(readAll(items, 'walk:the-guard/2~7')).toEqual({
      ok: false,
      error: {
        code: 'unresolved-reference',
        reason: 'block 2 of step the-guard has 5 items',
      },
    });
    expect(readAll(items, 'openspec:design#open-questions~9')).toMatchObject({
      ok: false,
      error: { reason: "'Open Questions' has 4 items" },
    });
    expect(readAll(items, 'openspec:design#open-questions~1.1')).toMatchObject({
      ok: false,
      error: { reason: "item 1 of 'Open Questions' has 0 items" },
    });
  });
});

describe('context files (add-plan-phase D4)', () => {
  const plan = indexed(
    planBundle({ context: { 'src/greet.ts': numberedLines(8) } }),
  );

  it('lists them, reads them and makes each a file target', () => {
    expect(plan.context).toEqual(['src/greet.ts']);
    expect(plan.contextFiles).toEqual([{ path: 'src/greet.ts', lines: 8 }]);
    expect(targetsOf(plan)).toContainEqual({
      ref: 'code:src/greet.ts',
      kind: 'file',
      label: 'src/greet.ts (unchanged)',
      path: 'src/greet.ts',
    });
    expect(readAll(plan, 'code:src/greet.ts')).toMatchObject({
      ok: true,
      value: { text: numberedLines(8) },
    });
  });

  it('resolves lines of an unchanged file, on either side, to the same lines', () => {
    const lines = {
      ok: true,
      value: {
        ref: 'code:src/greet.ts#L4-L8',
        kind: 'file-lines',
        label: 'Lines 4–8 of src/greet.ts (unchanged)',
        text: 'line 4\nline 5\nline 6\nline 7\nline 8',
        path: 'src/greet.ts',
        lines: { side: 'new', first: 4, last: 8 },
      },
    };
    expect(readAll(plan, 'code:src/greet.ts#L4-L8')).toEqual(lines);
    expect(readAll(plan, 'code:src/greet.ts#old-L4-L8')).toEqual(lines);
    expect(readAll(plan, 'code:src/greet.ts#L9')).toMatchObject({
      ok: false,
      error: { reason: 'src/greet.ts has 8 lines' },
    });
  });

  it('says that a file is neither touched nor bundled for context', () => {
    expect(readAll(plan, 'code:src/other.ts#L1')).toMatchObject({
      ok: false,
      error: {
        code: 'unresolved-reference',
        reason:
          'src/other.ts is not a touched file and not bundled for context (files/context/src/other.ts)',
      },
    });
  });

  it('keeps the back-links of the story on the unchanged file', () => {
    expect(backlinksOf(plan, 'code:src/greet.ts')).toEqual([
      'walk:greet-takes-an-optional-name/1',
      'walk:greet-takes-an-optional-name/2/main',
      'walk:greet-takes-an-optional-name/2/greet',
    ]);
  });

  it('prefers the touched file when a path is both', () => {
    const both = indexed(
      buildBundle({
        files: { 'src/greet.ts': { before: 'a\n', after: 'b\n' } },
        context: { 'src/greet.ts': PLAN_CONTEXT_FILE },
        walkthrough: '# T\n',
      }),
    );
    expect(readAll(both, 'code:src/greet.ts#L1')).toMatchObject({
      ok: true,
      value: { text: 'b', label: 'Line 1 of src/greet.ts' },
    });
    expect(
      targetsOf(both).filter((t) => t.ref === 'code:src/greet.ts'),
    ).toHaveLength(1);
  });
});
