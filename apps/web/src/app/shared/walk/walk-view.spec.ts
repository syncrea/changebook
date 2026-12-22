import { parseWalkthrough } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { NO_FILES, type LoadedFiles } from '../../data/file-parts.store';
import { versionOf } from '../../data/mock/mock-data';
import { previewOf, PREVIEW_LINES } from './ref-preview';
import {
  canonicalOf,
  scrollToShow,
  stepInView,
  stepThreadsOf,
  stepViewsOf,
} from './walk-view';

const version = versionOf('hello-bundle-v2');
const example = version.index;
const loaded: LoadedFiles = { parts: version.parts, failed: () => false };

const thread = (
  target: string,
  state: 'open' | 'resolved',
  extra: Partial<Thread> = {},
): Thread =>
  ({
    id: `c_${target}`,
    anchor: { target },
    state,
    draft: false,
    placement: { version: 2, result: 'same', target },
    ...extra,
  }) as unknown as Thread;

describe('the walkthrough as the tab shows it', () => {
  it('numbers the steps after the intro, names them in plain text and links each to the next', () => {
    const steps = stepViewsOf(example.walkthrough);
    expect(steps.map((s) => [s.number, s.name, s.next?.name])).toEqual([
      [0, 'Intro', 'First the greeting takes a name'],
      [
        1,
        'First the greeting takes a name',
        'Then the command line passes it on',
      ],
      [2, 'Then the command line passes it on', undefined],
    ]);
    expect(steps[2]?.blocks.map((b) => b.target)).toEqual([
      'walk:then-the-command-line-passes-it-on/1',
      'walk:then-the-command-line-passes-it-on/2',
    ]);
  });

  it("gives a diagram's linked nodes their canonical references and leaves out links that are none", () => {
    const walkthrough = parseWalkthrough(
      [
        '## Flow',
        '',
        '```mermaid',
        'flowchart LR',
        '  a[A] --> b[B] --> c[C]',
        '  click a "patch:src/a.ts#L5-L5"',
        '  click b "https://example.org"',
        '  click c "spec:greeting#greet-by-name"',
        '```',
      ].join('\n'),
    );
    const [block] = stepViewsOf(walkthrough)[1]?.blocks ?? [];
    expect(block?.kind).toBe('diagram');
    expect(block?.links).toEqual({
      a: 'patch:src/a.ts#L5',
      c: 'spec:greeting#greet-by-name',
    });
  });

  it('names a step without its Markdown, and keeps the intro when the file starts with a step', () => {
    const steps = stepViewsOf(
      parseWalkthrough(
        '## Then `main` reads [the flag](patch:src/a.ts)\n\nText.',
      ),
    );
    expect(steps.map((s) => s.name)).toEqual([
      'Intro',
      'Then main reads the flag',
    ]);
    expect(steps[0]?.blocks).toEqual([]);
  });

  it('marks steps with open threads over resolved ones, and leaves out drafts and outdated threads', () => {
    const marks = stepThreadsOf([
      thread('walk:one/1', 'resolved'),
      thread('walk:one/2/node', 'open'),
      thread('walk:two', 'resolved'),
      thread('walk:three/1', 'open', { draft: true }),
      thread('walk:four/1', 'open', {
        placement: { version: 2, result: 'outdated' },
      } as Partial<Thread>),
      thread('patch:src/a.ts#L1', 'open'),
    ]);
    expect(Object.fromEntries(marks)).toEqual({
      one: 'open',
      two: 'resolved',
    });
  });

  it('counts the last step whose top passed the line as the one in view', () => {
    expect(stepInView([200, 900, 1500], 140)).toBe(0);
    expect(stepInView([-400, 120, 700], 140)).toBe(1);
    expect(stepInView([-900, -500, 40], 140)).toBe(2);
  });

  it('compares references in their canonical form', () => {
    expect(canonicalOf('patch:src/greet.ts#L5-L5')).toBe(
      'patch:src/greet.ts#L5',
    );
    expect(canonicalOf('javascript:alert(1)')).toBeUndefined();
    expect(canonicalOf(null)).toBeUndefined();
  });
});

describe('previews of references', () => {
  it(`shows at most ${PREVIEW_LINES} lines of code and says how many more there are`, () => {
    const preview = previewOf(example, loaded, 'code:src/greet.ts');
    expect(preview?.code).toBe(true);
    const lines =
      version
        .parts('src/greet.ts')
        ?.contents?.new?.replace(/\n+$/, '')
        .split('\n').length ?? 0;
    expect(preview?.text.split('\n').length).toBe(
      Math.min(lines, PREVIEW_LINES),
    );
    expect(preview?.more).toBe(Math.max(0, lines - PREVIEW_LINES));
  });

  it('shows the first paragraph of prose, and nothing for a reference that does not resolve', () => {
    const preview = previewOf(example, NO_FILES, 'spec:greeting#greet-by-name');
    expect(preview?.code).toBe(false);
    expect(preview?.text).not.toContain('\n\n');
    expect(
      previewOf(example, NO_FILES, 'spec:greeting#nothing-here'),
    ).toBeUndefined();
  });

  it('names a diff whose file has not arrived and says it is loading, or that it failed', () => {
    const waiting = previewOf(example, NO_FILES, 'patch:src/greet.ts#L4-L8');
    expect(waiting).toMatchObject({ code: true, loading: 'loading', text: '' });
    expect(waiting?.label).toContain('src/greet.ts');
    const failed: LoadedFiles = { parts: () => undefined, failed: () => true };
    expect(
      previewOf(example, failed, 'patch:src/greet.ts#L4-L8')?.loading,
    ).toBe('failed');
    expect(
      previewOf(example, loaded, 'patch:src/greet.ts#L4-L8')?.loading,
    ).toBeUndefined();
  });
});

describe('the step in view stays in a long rail', () => {
  const list = { top: 100, bottom: 500 };

  it('scrolls only as far as the step and its neighbour need', () => {
    expect(scrollToShow(list, { top: 300, bottom: 340 })).toBe(0);
    expect(scrollToShow(list, { top: 600, bottom: 640 })).toBe(180);
    expect(scrollToShow(list, { top: 40, bottom: 80 })).toBe(-100);
  });
});
