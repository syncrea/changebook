import { parseDiagram } from './mermaid.js';
import { parseWalkthrough } from './parse.js';

describe('parseWalkthrough', () => {
  it('splits the title, the intro, the steps and their blocks', () => {
    const walkthrough = parseWalkthrough(
      [
        '# The change',
        '',
        'Intro text.',
        '',
        '## First the guard',
        '',
        'A paragraph with [a link](patch:src/a.ts#L1).',
        '',
        '```mermaid',
        'flowchart LR',
        '  a --> b',
        '```',
        '',
        '- one',
        '- two',
        '',
        '## Then the passkey',
        '',
        '![shot](asset:shot.png)',
        '',
      ].join('\n'),
    );
    expect(walkthrough.title).toBe('The change');
    expect(
      walkthrough.steps.map((s) => [s.slug, s.blocks.map((b) => b.kind)]),
    ).toEqual([
      ['intro', ['paragraph']],
      ['first-the-guard', ['paragraph', 'diagram', 'list']],
      ['then-the-passkey', ['image']],
    ]);
    expect(walkthrough.links).toEqual([
      {
        destination: 'patch:src/a.ts#L1',
        text: 'a link',
        image: false,
        line: 7,
        place: 'walk:first-the-guard/1',
      },
      {
        destination: 'asset:shot.png',
        text: 'shot',
        image: true,
        line: 19,
        place: 'walk:then-the-passkey/1',
      },
    ]);
    expect(walkthrough.steps[1]?.blocks[0]?.text).toBe(
      'A paragraph with a link.',
    );
  });

  it('finds no title when the walkthrough starts with a paragraph, and a second # heading', () => {
    const walkthrough = parseWalkthrough(
      'Text first.\n\n# Late title\n\n## Step\n\nx\n',
    );
    expect(walkthrough.title).toBeUndefined();
    expect(walkthrough.extraTitles).toEqual([3]);
  });

  it('keeps intro reserved and numbers equal step headings', () => {
    const walkthrough = parseWalkthrough(
      '# T\n\n## Intro\n\na\n\n## Tests\n\nb\n\n## Tests\n\nc\n',
    );
    expect(walkthrough.steps.map((s) => s.slug)).toEqual([
      'intro',
      'intro-2',
      'tests',
      'tests-2',
    ]);
  });

  it('marks raw HTML', () => {
    const walkthrough = parseWalkthrough(
      '# T\n\n## S\n\nSome <b>bold</b> text.\n',
    );
    expect(walkthrough.steps[1]?.blocks[0]?.html).toBe(true);
  });
});

describe('parseDiagram', () => {
  it('reads nodes, both click forms, callbacks and directives', () => {
    const diagram = parseDiagram(
      [
        '%%{init: {"theme": "dark"}}%%',
        'flowchart LR',
        '  cli[changebook publish] --> api[POST /api/bundles/:id/versions]',
        '  api -->|stores| store[(versions on disk)]',
        '  click cli "patch:packages/cli/src/publish.ts#L1-L60"',
        '  click api href "spec:api-bundles#publish-a-version" "The route\'s requirement" _blank',
        '  click store call alert(1)',
        '  click cli doSomething',
        '  click api "unclosed',
      ].join('\n'),
    );
    expect(diagram.type).toBe('flowchart');
    expect(diagram.linkable).toBe(true);
    expect(diagram.nodes).toEqual([
      { id: 'cli', label: 'changebook publish' },
      { id: 'api', label: 'POST /api/bundles/:id/versions' },
      { id: 'store', label: 'versions on disk' },
    ]);
    expect(diagram.clicks).toEqual([
      {
        node: 'cli',
        ref: 'patch:packages/cli/src/publish.ts#L1-L60',
        offset: 4,
      },
      {
        node: 'api',
        ref: 'spec:api-bundles#publish-a-version',
        tooltip: "The route's requirement",
        offset: 5,
      },
    ]);
    expect(diagram.callbacks).toEqual([6, 7]);
    expect(diagram.badClicks).toEqual([8]);
    expect(diagram.directives).toEqual([0]);
    expect(diagram.source).not.toMatch(/click|%%\{/);
  });

  it.each([
    [
      'classDiagram\n  class Guard\n  Guard <|-- Passkey',
      ['Guard', 'Passkey'],
      true,
    ],
    [
      'stateDiagram-v2\n  [*] --> Draft\n  Draft --> InReview: publish',
      ['Draft', 'InReview'],
      true,
    ],
    ['sequenceDiagram\n  cli->>api: POST', ['cli', 'api'], false],
  ])('scans the ids of %j', (source, ids, linkable) => {
    const diagram = parseDiagram(source);
    expect(diagram.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(ids));
    expect(diagram.linkable).toBe(linkable);
  });
});

describe('items and options (add-list-items-and-quick-decisions)', () => {
  it('gives a list block its items, nested ones too', () => {
    const walk = parseWalkthrough('# T\n\n## S\n\n- a\n- b\n  - c\n');
    const block = walk.steps[1]?.blocks[0];
    expect(block?.items.map((i) => i.text)).toEqual(['a', 'b\nc']);
    expect(block?.items[1]?.items[0]?.path).toEqual([2, 1]);
  });

  it('merges a top-level option list into the block before it', () => {
    const walk = parseWalkthrough(
      '# T\n\n## S\n\nThe cache could live in memory or on disk.\n\n- ( ) In memory\n- (*) On disk\n\nMore text.\n',
    );
    const blocks = walk.steps[1]?.blocks ?? [];
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.options).toEqual([
      { id: 'in-memory', label: 'In memory' },
      { id: 'on-disk', label: 'On disk', recommended: true },
    ]);
    expect(blocks[1]?.text).toBe('More text.');
    expect(walk.optionIssues).toEqual([]);
  });

  it('calls an option list first in a step an orphan', () => {
    const walk = parseWalkthrough('# T\n\n## S\n\n- ( ) A\n- ( ) B\n');
    expect(walk.steps[1]?.blocks).toEqual([]);
    expect(walk.optionIssues.map((i) => [i.code, i.line])).toEqual([
      ['option-list-orphan', 5],
    ]);
  });
});
