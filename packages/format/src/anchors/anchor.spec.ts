import type { BundleFiles } from '../files.js';
import { indexBundle, versionSource } from '../index/build.js';
import type { FileParts, VersionSource } from '../index/types.js';
import {
  buildBundle,
  numberedLines,
  PLAN_CONTEXT_FILE,
  planBundle,
} from '../testing/build-bundle.js';
import { loadExample } from '../testing/examples.js';
import {
  anchorPartsOf,
  placeAnchor,
  placementFiles,
  quoteOf,
  snapshotOf,
  type Anchor,
} from './anchor.js';

/** A bundle's skeleton with the parts of all its files. */
const indexed = (files: BundleFiles): VersionSource =>
  versionSource(indexBundle(files));

const BASE = numberedLines(30);
const V2 = BASE.replace('line 12\n', 'line 12 checks the key\n');
const walk = (step: string, blocks: readonly string[]): string =>
  `# T\n\n## ${step}\n\n${blocks.join('\n\n')}\n`;
const GUARD_BLOCKS = [
  'One.',
  'Two [lines](patch:src/guard.ts#L12-L13).',
  'It checks the key twice, on purpose.',
];

const version = (
  n: number,
  after: string,
  options: {
    readonly path?: string;
    readonly blocks?: readonly string[];
    readonly step?: string;
  } = {},
) => {
  const path = options.path ?? 'src/guard.ts';
  return indexed(
    buildBundle({
      version: n,
      files: {
        [path]: {
          before: BASE,
          after,
          ...(path === 'src/guard.ts' ? {} : { from: 'src/guard.ts' }),
        },
      },
      walkthrough: walk(
        options.step ?? 'Guard',
        options.blocks ?? GUARD_BLOCKS,
      ),
    }),
  );
};

const anchorOn = (
  index: ReturnType<typeof version>,
  target: string,
  quote?: Anchor['quote'],
): Anchor => {
  const snapshot = snapshotOf(index, target, quote);
  if (!snapshot.ok) throw new Error(snapshot.error.reason);
  return {
    version: 2,
    target,
    ...(quote === undefined ? {} : { quote }),
    snapshot: snapshot.value,
  };
};

const v2 = version(2, V2);
const onLines = anchorOn(v2, 'patch:src/guard.ts#L12-L13');

describe('snapshotOf', () => {
  it('takes the text of the commented lines', () => {
    expect(onLines.snapshot).toBe('line 12 checks the key\nline 13');
  });

  it('keeps a quote with the text around it', () => {
    const block = 'It checks the key twice, on purpose.';
    const quote = quoteOf(block, 3, 23);
    expect(quote).toEqual({
      exact: 'checks the key twice',
      prefix: 'It ',
      suffix: ', on purpose.',
    });
    expect(snapshotOf(v2, 'walk:guard/3', quote)).toEqual({
      ok: true,
      value: block,
    });
  });

  it.each([
    ['patch:src/none.ts#L1', undefined, 'unresolved-reference'],
    [
      'walk:guard/3',
      { exact: 'not there', prefix: '', suffix: '' },
      'quote-not-found',
    ],
    ['patch:src/guard.ts#L0', undefined, 'bad-reference'],
  ])('refuses %s', (target, quote, code) => {
    expect(snapshotOf(v2, target, quote)).toMatchObject({
      ok: false,
      error: { code },
    });
  });
});

describe('placeAnchor', () => {
  it.each([
    [
      'unchanged lines',
      version(3, V2),
      { result: 'same', target: 'patch:src/guard.ts#L12-L13' },
    ],
    [
      'lines shifted by an insertion above',
      version(3, numberedLines(5, 'new') + V2),
      { result: 'moved', target: 'patch:src/guard.ts#L17-L18' },
    ],
    [
      'rewritten lines',
      version(
        3,
        V2.replace('line 12 checks the key\n', 'line 12 trusts the key\n'),
      ),
      { result: 'changed', target: 'patch:src/guard.ts#L12-L13' },
    ],
    [
      'a renamed file',
      version(3, V2, { path: 'src/auth/guard.ts' }),
      { result: 'moved', target: 'patch:src/auth/guard.ts#L12-L13' },
    ],
    [
      'lines no longer in the diff',
      version(3, BASE.replace('line 1\n', 'first\n')),
      { result: 'outdated' },
    ],
  ])('places a comment on %s', (_, v3, expected) => {
    expect(placeAnchor(onLines, v2, v3)).toEqual(expected);
  });

  it('follows a block to another place in its step, and gives up when the step is gone', () => {
    const anchor = anchorOn(v2, 'walk:guard/3');
    const moved = version(3, V2, { blocks: ['New first.', ...GUARD_BLOCKS] });
    expect(placeAnchor(anchor, v2, moved)).toEqual({
      result: 'moved',
      target: 'walk:guard/4',
    });
    expect(
      placeAnchor(
        anchor,
        v2,
        version(3, V2, { step: 'Something else', blocks: ['Other text.'] }),
      ),
    ).toEqual({ result: 'outdated' });
    expect(
      placeAnchor(
        anchor,
        v2,
        version(3, V2, { blocks: ['One.', 'Two.', 'It checks the key once.'] }),
      ),
    ).toEqual({ result: 'changed', target: 'walk:guard/3' });
  });

  it('turns a placement whose quote is gone into changed', () => {
    const quoted = anchorOn(
      v2,
      'walk:guard',
      quoteOf('It checks the key twice', 3, 23),
    );
    const v3 = version(3, V2, {
      blocks: [
        'One.',
        'Two [lines](patch:src/guard.ts#L12-L13).',
        'It checks the key once.',
        'It checks the key twice, on purpose.',
      ],
    });
    expect(placeAnchor(quoted, v2, v3)).toMatchObject({ result: 'changed' });
    const lineQuote = anchorOn(
      v2,
      'patch:src/guard.ts#L12-L13',
      quoteOf('line 12 checks the key', 8, 22),
    );
    expect(
      placeAnchor(lineQuote, v2, version(3, numberedLines(2, 'x') + V2)),
    ).toEqual({ result: 'moved', target: 'patch:src/guard.ts#L14-L15' });
  });

  it('follows a diagram node to another block of its step', () => {
    const diagram = '```mermaid\nflowchart LR\n  api[the API] --> store\n```';
    const before = version(2, V2, {
      blocks: [diagram, 'Text [x](patch:src/guard.ts#L12).'],
    });
    const after = version(3, V2, {
      blocks: ['Intro [x](patch:src/guard.ts#L12).', diagram],
    });
    expect(
      placeAnchor(anchorOn(before, 'walk:guard/1/api'), before, after),
    ).toEqual({ result: 'moved', target: 'walk:guard/2/api' });
  });

  it("keeps a comment on the example's first step in version 2", () => {
    const v1 = indexed(loadExample('hello-bundle'));
    const next = indexed(loadExample('hello-bundle-v2'));
    const target = 'walk:first-the-greeting-takes-a-name/1';
    const anchor = anchorOn(v1, target, {
      exact: 'falls back to world',
      prefix: '',
      suffix: '',
    });
    expect(placeAnchor(anchor, v1, next)).toEqual({ result: 'same', target });
    expect(placeAnchor(anchorOn(v1, 'bundle'), v1, next)).toEqual({
      result: 'same',
      target: 'bundle',
    });
  });
});

describe('anchors on list items (add-list-items-and-quick-decisions)', () => {
  const QUESTION = [
    '- Should publish refuse a bundle without a walkthrough?',
    '  - ( ) Yes, refuse it',
    '  - (*) No, warn only',
  ];
  const design = (n: number, items: readonly string[]) =>
    indexed(
      buildBundle({
        version: n,
        files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
        walkthrough: '# T\n\n## S\n\nText.\n',
        extra: {
          'openspec/design.md': `# D\n\n## Open Questions\n\n${items.join('\n')}\n`,
        },
        json: { openspec: 'x' },
      }),
    );
  const V1 = design(1, ['- Where does the cache live?', ...QUESTION]);
  const TARGET = 'openspec:design#open-questions~2';

  const anchor = (): Anchor => {
    const parts = anchorPartsOf(V1, TARGET);
    if (!parts.ok) throw new Error(parts.error.reason);
    return { version: 1, target: TARGET, ...parts.value };
  };

  it('keeps the options of a decision, the snapshot without them', () => {
    expect(anchor()).toEqual({
      version: 1,
      target: TARGET,
      snapshot: 'Should publish refuse a bundle without a walkthrough?',
      options: [
        { id: 'yes-refuse-it', label: 'Yes, refuse it' },
        { id: 'no-warn-only', label: 'No, warn only', recommended: true },
      ],
    });
  });

  it('is the same where nothing changed', () => {
    expect(placeAnchor(anchor(), V1, V1)).toEqual({
      result: 'same',
      target: TARGET,
    });
  });

  it('moves with the item when one is inserted above', () => {
    const v2 = design(2, [
      '- A new first question',
      '- Where does the cache live?',
      ...QUESTION,
    ]);
    expect(placeAnchor(anchor(), V1, v2)).toEqual({
      result: 'moved',
      target: 'openspec:design#open-questions~3',
    });
  });

  it('is changed at the reworded item, not at the one inserted above', () => {
    const v2 = design(2, [
      '- A new first question',
      '- Where does the cache live?',
      '- Should publish refuse every bundle without a walkthrough?',
      '  - ( ) Yes, refuse it',
      '  - (*) No, warn only',
    ]);
    expect(placeAnchor(anchor(), V1, v2)).toEqual({
      result: 'changed',
      target: 'openspec:design#open-questions~3',
    });
  });

  it('is changed when the question was decided and its options removed', () => {
    const v2 = design(2, [
      '- Where does the cache live?',
      '- Decided: warn only.',
    ]);
    expect(placeAnchor(anchor(), V1, v2)).toEqual({
      result: 'changed',
      target: TARGET,
    });
  });

  it('is at most changed when the options differ', () => {
    const v2 = design(2, [
      '- Where does the cache live?',
      QUESTION[0] as string,
      '  - ( ) Yes, refuse it',
      '  - ( ) Only in CI',
    ]);
    expect(placeAnchor(anchor(), V1, v2)).toEqual({
      result: 'changed',
      target: TARGET,
    });
  });

  it('is outdated when no item is like it any more', () => {
    const v2 = design(2, ['- Something else entirely']);
    expect(placeAnchor(anchor(), V1, v2)).toEqual({ result: 'outdated' });
  });
});

describe('the example decision', () => {
  it('is open in version 1 and changed once version 2 answers it', () => {
    const v1 = indexed(loadExample('hello-bundle'));
    const v2 = indexed(loadExample('hello-bundle-v2'));
    const target = 'openspec:design#open-questions~1';
    const parts = anchorPartsOf(v1, target);
    if (!parts.ok) throw new Error(parts.error.reason);
    expect(parts.value.options?.map((o) => o.id)).toEqual([
      'yes-fall-back',
      'no-greet-the-empty-name',
    ]);
    expect(placeAnchor({ version: 1, target, ...parts.value }, v1, v2)).toEqual(
      { result: 'changed', target },
    );
  });
});

describe('threads from plan to build (add-plan-phase D7)', () => {
  const story = (
    n: number,
    steps: Readonly<Record<string, readonly string[]>>,
  ) =>
    indexed(
      buildBundle({
        version: n,
        files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
        walkthrough: `# T\n\n${Object.entries(steps)
          .map(([heading, blocks]) => `## ${heading}\n\n${blocks.join('\n\n')}`)
          .join('\n\n')}\n`,
      }),
    );
  const DIAGRAM = '```mermaid\nflowchart LR\n  cli[the CLI] --> git\n```';
  const plan = story(1, {
    'The CLI will collect context files': [
      'It reads every code: reference of the story.',
      'The CLI will copy each file from git at head.',
      DIAGRAM,
    ],
    'Other things': ['Unrelated.'],
  });
  const build = story(2, {
    'The CLI collects context files': [
      'It reads every code: reference of the story.',
      'The CLI copies each file from git at head.',
      DIAGRAM,
    ],
    'Other things': ['Unrelated.'],
  });
  const STEP = 'walk:the-cli-will-collect-context-files';
  const NEW_STEP = 'walk:the-cli-collects-context-files';

  it.each([
    ['an unchanged paragraph', `${STEP}/1`, 'moved', `${NEW_STEP}/1`],
    [
      'a paragraph turned from future to present',
      `${STEP}/2`,
      'changed',
      `${NEW_STEP}/2`,
    ],
    ['a diagram node', `${STEP}/3/cli`, 'moved', `${NEW_STEP}/3/cli`],
    ['the step itself', STEP, 'changed', NEW_STEP],
  ])(
    'follows %s into the step whose heading was reworded',
    (_, target, result, placed) => {
      expect(placeAnchor(anchorOn(plan, target), plan, build)).toEqual({
        result,
        target: placed,
      });
    },
  );

  it('follows a step whose heading changed entirely by its blocks', () => {
    const renamed = story(2, {
      'Collecting what the story points at': [
        'It reads every code: reference of the story.',
        'Something new.',
      ],
    });
    expect(placeAnchor(anchorOn(plan, `${STEP}/2`), plan, renamed)).toEqual({
      result: 'changed',
      target: 'walk:collecting-what-the-story-points-at/2',
    });
  });

  it('places a reworded block at its new place, not at a paragraph inserted above', () => {
    const v1 = story(1, {
      Phase: ['The phase will live in bundle.json, per version.', 'Other.'],
    });
    const v2 = story(2, {
      Phase: [
        'A new paragraph about something unrelated entirely.',
        'The phase lives in bundle.json, per version.',
        'Other.',
      ],
    });
    expect(placeAnchor(anchorOn(v1, 'walk:phase/1'), v1, v2)).toEqual({
      result: 'changed',
      target: 'walk:phase/2',
    });
  });

  describe('lines of an unchanged file', () => {
    const v1 = indexed(planBundle());
    const onLine = anchorOn(v1, 'code:src/greet.ts#L1');
    const touching = (after: string) =>
      indexed(
        buildBundle({
          version: 2,
          files: { 'src/greet.ts': { before: PLAN_CONTEXT_FILE, after } },
          walkthrough: '# T\n',
        }),
      );

    it('follow the file into the build that changes it', () => {
      expect(
        placeAnchor(
          onLine,
          v1,
          touching(`// one\n// two\n${PLAN_CONTEXT_FILE}`),
        ),
      ).toEqual({ result: 'moved', target: 'code:src/greet.ts#L3' });
    });

    it('are changed where the build rewrote them, outdated where the file is gone', () => {
      expect(
        placeAnchor(
          onLine,
          v1,
          touching(PLAN_CONTEXT_FILE.replace('Hello, world', 'Hello')),
        ),
      ).toEqual({ result: 'changed', target: 'code:src/greet.ts#L1' });
      const without = indexed(
        buildBundle({
          version: 2,
          files: { 'src/b.ts': { after: 'b\n' } },
          walkthrough: '# T\n',
        }),
      );
      expect(placeAnchor(onLine, v1, without)).toEqual({ result: 'outdated' });
    });

    it('stay in a later plan that still holds the file, the whole file too', () => {
      const v2 = indexed(
        planBundle({
          version: 2,
          context: { 'src/greet.ts': `// new\n${PLAN_CONTEXT_FILE}` },
        }),
      );
      expect(placeAnchor(onLine, v1, v2)).toEqual({
        result: 'moved',
        target: 'code:src/greet.ts#L2',
      });
      const whole = anchorOn(v1, 'code:src/greet.ts');
      expect(
        placeAnchor(whole, v1, indexed(planBundle({ version: 2 }))),
      ).toEqual({
        result: 'same',
        target: 'code:src/greet.ts',
      });
      expect(placeAnchor(whole, v1, v2)).toEqual({
        result: 'changed',
        target: 'code:src/greet.ts',
      });
    });
  });
});

describe('the example plan and its build (add-plan-phase D11)', () => {
  const plan = indexed(loadExample('hello-plan'));
  const build = indexed(loadExample('hello-plan-v2'));
  const thread = (target: string): Anchor => {
    const parts = anchorPartsOf(plan, target);
    if (!parts.ok) throw new Error(parts.error.reason);
    return { version: 1, target, ...parts.value };
  };

  it.each([
    [
      'a block rewritten from plan to build',
      'walk:the-command-line-passes-it-on/2',
      { result: 'changed', target: 'walk:the-command-line-passes-it-on/2' },
    ],
    [
      'a block the build kept',
      'walk:the-command-line-passes-it-on/3',
      { result: 'same', target: 'walk:the-command-line-passes-it-on/3' },
    ],
    [
      'the open question of the walkthrough, decided',
      'walk:open-questions/1~1',
      { result: 'changed', target: 'walk:open-questions/1~1' },
    ],
    [
      'the open question of the design, decided',
      'openspec:design#open-questions~1',
      { result: 'changed', target: 'openspec:design#open-questions~1' },
    ],
    [
      'a line of the unchanged file the build then changed',
      'code:src/greet.ts#L1',
      { result: 'changed', target: 'code:src/greet.ts#L1' },
    ],
  ])('places a thread on %s', (_, target, expected) => {
    expect(placeAnchor(thread(target), plan, build)).toEqual(expected);
  });

  it('bundles the unchanged file in the plan, not in the build', () => {
    expect(plan.context).toEqual(['src/greet.ts']);
    expect(build.context).toEqual([]);
  });
});

describe('placing over file parts (lean-version-index D4)', () => {
  /** A version whose parts count the files asked for and hold only `loaded`, if given. */
  const counting = (
    source: VersionSource,
    loaded?: readonly string[],
  ): { readonly source: VersionSource; readonly asked: string[] } => {
    const asked: string[] = [];
    const parts: FileParts = (path) => {
      asked.push(path);
      return loaded === undefined || loaded.includes(path)
        ? source.parts(path)
        : undefined;
    };
    return { source: { ...source, parts }, asked };
  };
  const v3 = version(3, numberedLines(5, 'new') + V2);

  it('reads no file to place a walkthrough anchor', () => {
    const from = counting(v2, []);
    const to = counting(v3, []);
    expect(placementFiles('walk:guard/3', from.source, to.source)).toEqual([]);
    expect(
      placeAnchor(anchorOn(v2, 'walk:guard/3'), from.source, to.source),
    ).toEqual({ result: 'same', target: 'walk:guard/3' });
    expect([...from.asked, ...to.asked]).toEqual([]);
  });

  it('reads only the files placementFiles names, in the later version', () => {
    const renamed = version(3, V2, { path: 'src/check.ts' });
    for (const [later, path] of [
      [v3, 'src/guard.ts'],
      [renamed, 'src/check.ts'],
    ] as const) {
      const needed = placementFiles(onLines.target, v2, later);
      expect(needed).toEqual([path]);
      const from = counting(v2, []);
      const to = counting(later, needed);
      expect(placeAnchor(onLines, from.source, to.source).result).not.toBe(
        'outdated',
      );
      expect(from.asked).toEqual([]);
      expect(new Set(to.asked)).toEqual(new Set(needed));
    }
  });

  it('names the context file for a code: anchor on an unchanged file', () => {
    const plan = indexed(planBundle());
    expect(placementFiles('code:src/greet.ts#L3-L5', plan, plan)).toEqual([
      'src/greet.ts',
    ]);
  });

  it('refuses to place a line anchor without the file it needs', () => {
    expect(() => placeAnchor(onLines, v2, counting(v3, []).source)).toThrow(
      /not loaded/,
    );
  });
});
