import type { BundleFiles } from '../files.js';
import { LIMITS, type Limits } from '../limits.js';
import type { Finding } from '../schema/finding.js';
import { passes } from '../schema/finding.js';
import {
  buildBundle,
  numberedLines,
  PLAN_CONTEXT_FILE,
  planBundle,
} from '../testing/build-bundle.js';
import {
  loadExample,
  text,
  withBundleJson,
  withFiles,
} from '../testing/examples.js';
import { checkBundle } from './check.js';

const example = loadExample('hello-bundle');
const WALK = text(example, 'walkthrough.md');
const STEP1 = '## First the greeting takes a name';

const codes = (findings: readonly Finding[]): readonly string[] =>
  findings.map((f) => `${f.severity} ${f.code}`);
const walkthrough = (replace: string, by: string): BundleFiles =>
  withFiles(example, { 'walkthrough.md': WALK.replace(replace, by) });
const addToStep1 = (markdown: string): BundleFiles =>
  walkthrough(`${STEP1}\n`, `${STEP1}\n\n${markdown}\n`);
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0,
]);

describe('checkBundle', () => {
  it.each([
    'hello-bundle',
    'hello-bundle-v2',
    'hello-plan',
    'hello-plan-v2',
  ] as const)('passes the example %s without findings', (name) => {
    expect(checkBundle(loadExample(name))).toEqual([]);
  });

  it.each<[string, BundleFiles, string, Limits?]>([
    [
      'a stray file',
      withFiles(example, { 'notes.txt': 'x' }),
      'error unexpected-file',
    ],
    [
      'a missing patch',
      withFiles(example, { 'changes.patch': undefined }),
      'error missing-file',
    ],
    [
      'a path with ..',
      withFiles(example, { 'assets/../x.png': PNG }),
      'error bad-path',
    ],
    [
      'a path too long',
      withFiles(example, { [`assets/${'a'.repeat(260)}.png`]: PNG }),
      'error path-too-long',
    ],
    [
      'an unknown field',
      withBundleJson(example, (j) => ({ ...j, titel: 'x' })),
      'error schema',
    ],
    [
      'a file the patch does not touch',
      withBundleJson(example, (j) => ({
        ...j,
        files: [
          ...(j['files'] as unknown[]),
          {
            path: 'src/x.ts',
            change: 'added',
            additions: 1,
            deletions: 0,
            binary: false,
            before: false,
            after: true,
          },
        ],
      })),
      'error files-mismatch',
    ],
    [
      'after-content not from the patch',
      withFiles(example, {
        'files/after/src/greet.ts': text(
          example,
          'files/after/src/greet.ts',
        ).replace('greet(name)', 'greet(name!)'),
      }),
      'error patch-mismatch',
    ],
    [
      'a patch with stray text',
      withFiles(example, {
        'changes.patch': `junk\n${text(example, 'changes.patch')}`,
      }),
      'error patch-parse',
    ],
    [
      'no title',
      walkthrough('# Greet someone by name\n', 'Greet someone by name\n'),
      'error walkthrough-title',
    ],
    ['a second title', addToStep1('# Again'), 'error walkthrough-title'],
    [
      'a script link',
      addToStep1('[x](javascript:alert(1))'),
      'error unsafe-link',
    ],
    ['a relative link', addToStep1('[x](../README.md)'), 'error unsafe-link'],
    [
      'an image from the internet',
      addToStep1('![x](https://example.org/x.png)'),
      'error external-image',
    ],
    [
      'an image that is not an asset',
      addToStep1('![x](patch:src/greet.ts)'),
      'error image-not-asset',
    ],
    [
      'a reference that does not parse',
      addToStep1('[x](walk:Not-A-Slug)'),
      'error bad-reference',
    ],
    [
      'a callback',
      walkthrough(
        '  click main "',
        '  click main call alert(1)\n  click main "',
      ),
      'error diagram-callback',
    ],
    [
      'an unreadable click',
      walkthrough('  click main "', '  click main patch:x\n  click main "'),
      'error diagram-click',
    ],
    [
      'a click on no node',
      walkthrough(
        '  click main "',
        '  click nothing "walk:intro"\n  click main "',
      ),
      'error unknown-node',
    ],
    [
      'a click to a script',
      walkthrough(
        '  click main "',
        '  click argv "javascript:alert(1)"\n  click main "',
      ),
      'error unsafe-link',
    ],
    [
      'a click in a sequence diagram',
      addToStep1(
        '```mermaid\nsequenceDiagram\n  a->>b: x\n  click a "walk:intro"\n```',
      ),
      'warning click-not-linkable',
    ],
    [
      'a directive',
      walkthrough(
        'flowchart LR',
        '%%{init: {"theme": "dark"}}%%\nflowchart LR',
      ),
      'warning mermaid-directive',
    ],
    [
      'a keyword as a node id',
      walkthrough('greet[greet name]', 'graph[greet name]'),
      'error mermaid-reserved-id',
    ],
    ['raw HTML', addToStep1('Some <b>bold</b> text.'), 'warning raw-html'],
    [
      'a list that is half options',
      addToStep1('Where?\n\n- ( ) In memory\n- On disk, see D3'),
      'error option-list-mixed',
    ],
    [
      'an option list first in a step',
      addToStep1('- ( ) In memory\n- ( ) On disk'),
      'error option-list-orphan',
    ],
    [
      'two option lists for one paragraph',
      addToStep1(
        'Where?\n\n- ( ) In memory\n- ( ) On disk\n\n* ( ) Here\n* ( ) There',
      ),
      'error option-list-twice',
    ],
    [
      'one option only',
      addToStep1('- Should it refuse?\n  - ( ) Yes'),
      'error option-count',
    ],
    [
      'two options with one id',
      addToStep1('Where?\n\n- ( ) On disk\n- ( ) On disk!'),
      'error option-duplicate',
    ],
    [
      'an option with a link',
      addToStep1('Where?\n\n- ( ) As [D1](openspec:design#d1)\n- ( ) Not'),
      'error option-text',
    ],
    [
      'a pre-picked option',
      addToStep1('Where?\n\n- (x) In memory\n- ( ) On disk'),
      'warning option-marked',
    ],
    [
      'two recommendations',
      addToStep1('Where?\n\n- (*) In memory\n- (*) On disk'),
      'error option-recommended',
    ],
    [
      'options in a scenario',
      withFiles(example, {
        'openspec/specs/greeting/spec.md': `${text(example, 'openspec/specs/greeting/spec.md')}\n* ( ) Yes\n* ( ) No\n`,
      }),
      'error option-list-orphan',
    ],
    ['a long step', addToStep1('word '.repeat(401)), 'warning step-too-long'],
    [
      'a step without references',
      walkthrough(
        '## Then the command line',
        '## A plain step\n\nJust words.\n\n## Then the command line',
      ),
      'warning step-without-reference',
    ],
    [
      'no diagram',
      walkthrough(/```mermaid[\s\S]*?```\n/.exec(WALK)?.[0] ?? '', ''),
      'warning no-diagram',
    ],
    [
      'no steps',
      withFiles(example, {
        'walkthrough.md':
          '# Title\n\nOnly an intro with [the diff](patch:src/greet.ts).\n',
      }),
      'warning no-steps',
    ],
    [
      'openspec named but missing',
      withFiles(
        example,
        Object.fromEntries(
          [...example.keys()]
            .filter((p) => p.startsWith('openspec/'))
            .map((p) => [p, undefined]),
        ),
      ),
      'error openspec-missing',
    ],
    [
      'openspec present but not named',
      withBundleJson(example, ({ openspec: _, ...j }) => j),
      'error openspec-unnamed',
    ],
    [
      'an asset that is not an image',
      withFiles(example, { 'assets/shot.png': '<svg onload="alert(1)"/>' }),
      'error asset-type',
    ],
    [
      'an asset whose name lies',
      withFiles(example, { 'assets/shot.gif': PNG }),
      'error asset-type',
    ],
    [
      'an asset over its limit',
      withFiles(example, { 'assets/shot.png': PNG }),
      'error too-large',
      { ...LIMITS, assetBytes: 4 },
    ],
    [
      'a file over its limit',
      example,
      'error too-large',
      { ...LIMITS, fileBytes: 10 },
    ],
    [
      'too many references',
      example,
      'error too-many-references',
      { ...LIMITS, references: 2 },
    ],
    [
      'too many files',
      example,
      'error too-many-entries',
      { ...LIMITS, entries: 3 },
    ],
    [
      'too many touched files',
      example,
      'error too-many-files',
      { ...LIMITS, touchedFiles: 0 },
    ],
    [
      'a large diagram',
      example,
      'error too-large',
      { ...LIMITS, diagramChars: 10 },
    ],
  ])('finds %s', (_, files, expected, limits) => {
    expect(
      codes(checkBundle(files, limits === undefined ? {} : { limits })),
    ).toContain(expected);
  });

  it('reports a broken reference with its line and the closest requirements', () => {
    const findings = checkBundle(
      walkthrough('(spec:greeting#greet-by-name)', '(spec:greeting#greet-by)'),
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'unresolved-reference',
        file: 'walkthrough.md',
        line: 8,
        details: {
          ref: 'spec:greeting#greet-by',
          suggestions: ['greet-by-name'],
        },
      }),
    ]);
    expect(passes(findings)).toBe(false);
  });

  it('names the node, the diagram and the step of a keyword used as a node id', () => {
    const findings = checkBundle(
      walkthrough('--> greet[greet name]', '--> greet[greet name] --> end'),
    );
    expect(findings).toEqual([
      {
        severity: 'error',
        code: 'mermaid-reserved-id',
        message:
          'the node end in the flowchart (block 1 of step then-the-command-line-passes-it-on) is read by Mermaid as the keyword end, so the diagram does not render; rename the id (e.g. endNode)',
        file: 'walkthrough.md',
        line: 14,
        details: {
          node: 'end',
          keyword: 'end',
          place: 'walk:then-the-command-line-passes-it-on/1',
        },
      },
    ]);
    expect(passes(findings)).toBe(false);
  });

  it('reports an option list at its line, in an OpenSpec document', () => {
    const design = text(example, 'openspec/design.md');
    const lines = design.split('\n').length;
    expect(
      checkBundle(
        withFiles(example, {
          'openspec/design.md': `${design}\n## Open Questions\n\n- Refuse it?\n  - ( ) Yes\n`,
        }),
      ),
    ).toEqual([
      {
        severity: 'error',
        code: 'option-count',
        message: 'an option list has 1 option(s); give 2 to 6',
        file: 'openspec/design.md',
        line: lines + 4,
      },
    ]);
  });

  it('reads nothing else of a newer format', () => {
    expect(
      codes(
        checkBundle(
          withBundleJson(example, (j) => ({ ...j, format: 3, titel: 'x' })),
        ),
      ),
    ).toEqual(['error unknown-format']);
  });

  it('warns, and only warns, about a file left out as too large', () => {
    const omitted = withFiles(
      withBundleJson(example, (j) => ({
        ...j,
        files: [
          {
            path: 'src/greet.ts',
            change: 'modified',
            additions: 6,
            deletions: 3,
            binary: false,
            before: false,
            after: false,
            omitted: 'too-large',
          },
        ],
      })),
      {
        'files/before/src/greet.ts': undefined,
        'files/after/src/greet.ts': undefined,
        'walkthrough.md': WALK.replace(/\(code:[^)]*\)/g, ''),
      },
    );
    const findings = checkBundle(omitted);
    expect(codes(findings)).toEqual(['warning file-omitted']);
    expect(passes(findings)).toBe(true);
  });

  it('names the touched files the walkthrough never mentions', () => {
    const files = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `src/f${i + 1}.ts`,
        { after: numberedLines(2) },
      ]),
    );
    const links = Array.from(
      { length: 9 },
      (_, i) => `[f${i + 1}](patch:src/f${i + 1}.ts)`,
    ).join(' ');
    const findings = checkBundle(
      buildBundle({
        files,
        walkthrough: `# T\n\n## S\n\n${links}\n\n\`\`\`mermaid\nflowchart LR\n  a --> b\n\`\`\`\n`,
      }),
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'unreferenced-files',
        details: {
          paths: ['src/f10.ts', 'src/f11.ts', 'src/f12.ts'],
          count: 3,
          total: 12,
        },
      }),
    ]);
  });
});

describe('checkBundle on a plan (add-plan-phase)', () => {
  const plan = planBundle();

  it('passes a plan pointing at existing code without findings', () => {
    expect(checkBundle(plan)).toEqual([]);
  });

  it.each<[string, BundleFiles, string, Limits?]>([
    [
      'a context file that is also touched',
      planBundle({
        files: {
          'openspec/changes/add-name/design.md': { after: 'x\n' },
          'src/greet.ts': {
            before: PLAN_CONTEXT_FILE,
            after: `${PLAN_CONTEXT_FILE}// more\n`,
          },
        },
      }),
      'error context-touched',
    ],
    [
      'more context files than the limit',
      plan,
      'error too-many-files',
      { ...LIMITS, contextFiles: 0 },
    ],
    [
      'a context file over the limit of one file',
      plan,
      'error too-large',
      { ...LIMITS, fileBytes: 10 },
    ],
    [
      'a context file in a bundle of format 1',
      withBundleJson(plan, ({ phase: _, ...j }) => ({ ...j, format: 1 })),
      'error unexpected-file',
    ],
  ])('finds %s', (_, files, expected, limits) => {
    expect(
      codes(checkBundle(files, limits === undefined ? {} : { limits })),
    ).toContain(expected);
  });

  it('names the context file and the touched path', () => {
    const findings = checkBundle(
      withFiles(
        withBundleJson(example, (j) => ({ ...j, format: 2, phase: 'build' })),
        { 'files/context/src/greet.ts': PLAN_CONTEXT_FILE },
      ),
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'error',
        code: 'context-touched',
        file: 'files/context/src/greet.ts',
        details: { path: 'src/greet.ts' },
      }),
    ]);
  });

  it('warns about a context file nobody refers to', () => {
    const findings = checkBundle(
      withFiles(plan, { 'files/context/src/old.ts': 'old\n' }),
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'unused-context',
        file: 'files/context/src/old.ts',
      }),
    ]);
  });

  it('warns about a plan whose patch touches code, naming the files', () => {
    const findings = checkBundle(
      planBundle({
        files: {
          'openspec/changes/add-name/design.md': { after: 'x\n' },
          'src/greet.ts': { after: 'x\n' },
        },
        context: {},
        walkthrough: `${text(plan, 'walkthrough.md')
          .replaceAll('code:', 'patch:')
          .replace(/#L[0-9L-]+/g, '')}`,
      }),
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'plan-touches-code',
        details: { paths: ['src/greet.ts'] },
      }),
    ]);
  });

  it('accepts a plan kept outside OpenSpec, as a document of the project', () => {
    expect(
      codes(
        checkBundle(
          planBundle({
            files: {
              'openspec/changes/add-name/design.md': { after: 'x\n' },
              'docs/plans/greet-by-name.md': { after: 'x\n' },
            },
            context: {},
            walkthrough: `${text(plan, 'walkthrough.md')
              .replaceAll('code:', 'patch:')
              .replace(/#L[0-9L-]+/g, '')}`,
          }),
        ),
      ),
    ).not.toContain('warning plan-touches-code');
  });

  it('warns about interface files without a picture, in a build and in a plan that refers to them', () => {
    const story = (link: string, picture = ''): string =>
      `# T\n\n## A step\n\n[the page](${link}) changes.\n${picture}`;
    const picture = '\n![the page](asset:page.png)\n';
    const build = (path: string, shown = ''): readonly string[] =>
      codes(
        checkBundle(
          buildBundle({
            files: { [path]: { before: 'x\n', after: 'y\n' } },
            walkthrough: story(`patch:${path}`, shown),
            ...(shown === '' ? {} : { extra: { 'assets/page.png': PNG } }),
          }),
        ),
      );
    const missing = 'warning no-picture';
    expect(build('src/page.css')).toContain(missing);
    expect(build('src/page.component.ts')).toContain(missing);
    expect(build('src/page.css', picture)).not.toContain(missing);
    expect(build('src/page.test.tsx')).not.toContain(missing);
    expect(build('src/page.ts')).not.toContain(missing);
    expect(
      codes(
        checkBundle(
          planBundle({
            context: { 'src/page.css': 'x\n' },
            walkthrough: story('code:src/page.css'),
          }),
        ),
      ),
    ).toContain(missing);
  });

  it('does not count a build touching code as a plan', () => {
    expect(
      codes(
        checkBundle(withBundleJson(plan, (j) => ({ ...j, phase: 'build' }))),
      ),
    ).not.toContain('warning plan-touches-code');
  });

  it('counts a link to the OpenSpec change as mentioning its touched documents, and nothing else', () => {
    const unlinked = withFiles(plan, {
      'walkthrough.md': text(plan, 'walkthrough.md').replace(
        '[the decision](openspec:design#d1)',
        'the decision',
      ),
    });
    expect(checkBundle(unlinked)).toEqual([
      expect.objectContaining({
        code: 'unreferenced-files',
        details: {
          paths: ['openspec/changes/add-name/design.md'],
          count: 1,
          total: 1,
        },
      }),
    ]);
  });
});
