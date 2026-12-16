import { filesFromTexts, indexBundle } from '@changebook/format';

import { planVersionOf } from '../../data/mock/mock-data';
import { SHOUT_PLAN } from '../../data/mock/plan-bundles';
import { filesByStep, NOT_IN_STORY, stepFilter } from './changes';

const diff = (path: string): string[] => [
  `diff --git a/${path} b/${path}`,
  'index 1111111..2222222 100644',
  `--- a/${path}`,
  `+++ b/${path}`,
  '@@ -1,2 +1,2 @@',
  ' one',
  '-two',
  '+TWO',
];

const indexOf = (walkthrough: string, extra: Record<string, string> = {}) =>
  indexBundle(
    filesFromTexts({
      'changes.patch': `${['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'].flatMap(diff).join('\n')}\n`,
      'files/context/src/util.ts': 'export const util = 1;\n',
      'walkthrough.md': walkthrough,
      ...extra,
    }),
  ).index;

const STORY = `# A change

The intro names [a](patch:src/a.ts).

## Parse the input

[The parser](patch:src/b.ts#L2) and [its helper](code:src/util.ts#L1), see also [the next step](walk:render-it).

## Render it

\`\`\`mermaid
flowchart LR
  parse[parse] --> render[render]
  click render "patch:src/c.ts#L1-L2"
\`\`\`

A [broken link](patch:src/missing.ts) and [b again](patch:src/b.ts#L1).

## Why it matters

No file here, only [the first step](walk:parse-the-input).
`;

describe('the files by walkthrough step (the Changes tab step filter)', () => {
  const story = filesByStep(indexOf(STORY));

  it('lists the steps that refer to files, with text links and diagram clicks, in the order of the patch', () => {
    expect(story.steps).toEqual([
      { slug: 'intro', label: 'Intro', files: ['src/a.ts'], context: [] },
      {
        slug: 'parse-the-input',
        label: '1 · Parse the input',
        files: ['src/b.ts'],
        context: ['src/util.ts'],
      },
      {
        slug: 'render-it',
        label: '2 · Render it',
        files: ['src/b.ts', 'src/c.ts'],
        context: [],
      },
    ]);
  });

  it('does not follow links between steps, and ignores unresolved references', () => {
    expect(story.steps.map((s) => s.slug)).not.toContain('why-it-matters');
    expect(story.steps.flatMap((s) => s.files)).not.toContain('src/missing.ts');
  });

  it('lists the touched files no step refers to as not in the story, OpenSpec references not counting', () => {
    const index = indexOf(STORY, {
      'openspec/proposal.md':
        '# Proposal\n\n## Why\n\nSee [d](patch:src/d.ts).\n',
    });
    expect(index.refs.some((use) => use.target === 'patch:src/d.ts')).toBe(
      true,
    );
    const withSpec = filesByStep(index);
    expect(withSpec.untold).toEqual(['src/d.ts']);
    expect(story.untold).toEqual(['src/d.ts']);
  });

  it('counts the context files of a plan', () => {
    const plan = filesByStep(planVersionOf(SHOUT_PLAN).index);
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.steps.every((s) => s.files.length + s.context.length > 0)).toBe(
      true,
    );
  });

  it('has no steps when no step refers to a file, and then filters nothing', () => {
    const none = filesByStep(
      indexOf(
        '# A plan\n\n## The idea\n\nOnly words, and [a step](walk:intro).\n',
      ),
    );
    expect(none.steps).toEqual([]);
    expect(none.untold).toHaveLength(4);
    expect(stepFilter(none, NOT_IN_STORY)).toBeNull();
  });

  it('picks the files of a ?step=, of none, and all for an unknown or missing one', () => {
    expect(stepFilter(story, 'render-it')?.files).toEqual([
      'src/b.ts',
      'src/c.ts',
    ]);
    expect(stepFilter(story, NOT_IN_STORY)).toEqual({
      files: ['src/d.ts'],
      context: [],
    });
    expect(stepFilter(story, 'gone')).toBeNull();
    expect(stepFilter(story, null)).toBeNull();
  });
});
