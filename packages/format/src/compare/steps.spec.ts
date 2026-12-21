import { indexBundle } from '../index/build.js';
import type { VersionIndex } from '../index/types.js';
import { buildBundle, numberedLines } from '../testing/build-bundle.js';
import { stepsSince } from './steps.js';

const GUARD = numberedLines(30);

const version = (
  n: number,
  steps: readonly string[],
  files: Readonly<Record<string, string>> = {},
): VersionIndex =>
  indexBundle(
    buildBundle({
      version: n,
      files: Object.fromEntries(
        Object.entries({
          'src/guard.ts': GUARD,
          'src/other.ts': 'x\n',
          ...files,
        }).map(([path, after]) => [path, { after }]),
      ),
      walkthrough: `# T\n\nThe intro.\n\n${steps.join('\n\n')}\n`,
    }),
  ).index;

const GUARD_STEP = '## Guard\n\nIt [checks](patch:src/guard.ts#L12).';
const OTHER_STEP = '## Other\n\nThe [other](patch:src/other.ts).';
const v1 = version(1, [GUARD_STEP, OTHER_STEP]);

const newsOf = (later: VersionIndex): Record<string, string> =>
  Object.fromEntries(stepsSince(v1, later).steps);

describe('stepsSince', () => {
  it('finds nothing new in the same story over the same code', () => {
    expect(newsOf(version(2, [GUARD_STEP, OTHER_STEP]))).toEqual({
      intro: 'same',
      guard: 'same',
      other: 'same',
    });
  });

  it('tells new, changed and removed steps', () => {
    const v2 = version(2, [
      '## Guard\n\nIt [checks twice](patch:src/guard.ts#L12).',
      '## Fresh\n\nA [new one](patch:src/other.ts).',
    ]);
    expect(newsOf(v2)).toEqual({
      intro: 'same',
      guard: 'changed',
      fresh: 'new',
    });
    expect(stepsSince(v1, v2).removed).toEqual(['Other']);
  });

  it('does not take shifted line numbers for a change', () => {
    const moved = '## Guard\n\nIt [checks](patch:src/guard.ts#L14-L15).';
    expect(newsOf(version(2, [moved, OTHER_STEP]))).toMatchObject({
      guard: 'same',
    });
  });

  it('marks the same words about changed code, also when only a diagram points at it', () => {
    const files = { 'src/guard.ts': `more\n${GUARD}` };
    expect(newsOf(version(2, [GUARD_STEP, OTHER_STEP], files))).toEqual({
      intro: 'same',
      guard: 'code',
      other: 'same',
    });
    const diagram =
      '## Drawn\n\n```mermaid\nflowchart LR\n  g[guard]\n  click g "patch:src/guard.ts#L1"\n```';
    expect(
      stepsSince(version(1, [diagram]), version(2, [diagram], files)).steps.get(
        'drawn',
      ),
    ).toBe('code');
  });
});
