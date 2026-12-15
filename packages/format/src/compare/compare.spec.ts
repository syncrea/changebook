import { indexBundle } from '../index/build.js';
import type { BundleJson } from '../schema/bundle.js';
import { buildBundle, numberedLines } from '../testing/build-bundle.js';
import { compareVersions } from './compare.js';

const BASE = numberedLines(30);
const OTHER = numberedLines(5, 'other');
const STEPS = [
  '## Guard\n\nThe guard [checks](patch:src/guard.ts#L12).',
  '## Other\n\nThe [other file](patch:src/other.ts).',
];

const version = (
  n: number,
  guard: string,
  options: {
    readonly base?: string;
    readonly guardStep?: string;
    readonly id?: string;
  } = {},
) => {
  const bundle = buildBundle({
    version: n,
    ...(options.id === undefined ? {} : { id: options.id }),
    ...(options.base === undefined ? {} : { base: options.base }),
    files: {
      'src/guard.ts': { before: BASE, after: guard },
      'src/other.ts': { after: OTHER },
    },
    walkthrough: `# T\n\n${options.guardStep ?? STEPS[0]}\n\n${STEPS[1]}\n`,
    json:
      n >= 2
        ? {
            versionNote: `Note ${n}.`,
            addresses: [{ comment: `c_comment${n}`, reply: 'Done.' }],
          }
        : {},
  });
  return indexBundle(bundle);
};

const v2 = version(2, BASE.replace('line 12\n', 'line twelve\n'));
const v3 = version(
  3,
  BASE.replace('line 12\n', 'line twelve\nline 12b\n').replace(
    'line 13\n',
    'line thirteen\n',
  ),
  {
    guardStep:
      '## Guard\n\nThe guard [checks twice](patch:src/guard.ts#L12-L13).',
  },
);

describe('compareVersions', () => {
  it("lists what changed after feedback, and the later version's note", () => {
    const result = compareVersions(v2, v3);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.baseChanged).toBe(false);
    expect(result.value.files.map((f) => [f.path, f.status])).toEqual([
      ['src/guard.ts', 'changed'],
      ['src/other.ts', 'unchanged'],
    ]);
    expect(result.value.files[0]?.hunks?.[0]).toMatchObject({
      oldStart: 10,
      lines: expect.arrayContaining([
        ' line twelve',
        '-line 13',
        '+line 12b',
        '+line thirteen',
      ]),
    });
    expect(result.value.steps.map((s) => [s.slug, s.status])).toEqual([
      ['intro', 'unchanged'],
      ['guard', 'changed'],
      ['other', 'unchanged'],
    ]);
    expect(result.value.steps[1]?.blocks?.map((b) => b.op)).toEqual([
      'removed',
      'added',
    ]);
    expect(result.value.notes).toEqual([
      {
        version: 3,
        versionNote: 'Note 3.',
        addresses: [{ comment: 'c_comment3', reply: 'Done.' }],
      },
    ]);
  });

  it('says when the base changed and still compares the after-contents', () => {
    const rebased = version(3, BASE.replace('line 12\n', 'line twelve\n'), {
      base: 'c'.repeat(40),
    });
    const result = compareVersions(v2, rebased);
    expect(result).toMatchObject({ ok: true, value: { baseChanged: true } });
    if (result.ok)
      expect(result.value.files.every((f) => f.status === 'unchanged')).toBe(
        true,
      );
  });

  it('carries the notes of every version in between', () => {
    const v1 = version(1, BASE);
    const between = [v2.bundle, v3.bundle].filter(
      (b): b is BundleJson => b !== undefined,
    );
    const result = compareVersions(v1, v3, between);
    expect(result.ok && result.value.notes.map((n) => n.version)).toEqual([
      2, 3,
    ]);
  });

  it('marks files and steps added and removed', () => {
    const v4 = indexBundle(
      buildBundle({
        version: 4,
        files: {
          'src/guard.ts': {
            before: BASE,
            after: BASE.replace('line 1\n', 'one\n'),
          },
          'src/new.ts': { after: 'x\n' },
        },
        walkthrough: '# T\n\n## New\n\n[n](patch:src/new.ts)\n',
      }),
    );
    const result = compareVersions(v3, v4);
    expect(
      result.ok && result.value.files.map((f) => [f.path, f.status]),
    ).toEqual([
      ['src/guard.ts', 'changed'],
      ['src/new.ts', 'added'],
      ['src/other.ts', 'removed'],
    ]);
    expect(
      result.ok && result.value.steps.map((s) => [s.slug, s.status]),
    ).toEqual([
      ['intro', 'unchanged'],
      ['new', 'added'],
      ['guard', 'removed'],
      ['other', 'removed'],
    ]);
  });

  it.each([
    [
      'different bundles',
      version(3, BASE, { id: 'support-requests' }),
      'different-bundles',
    ],
    ['a first version not older', version(2, BASE), 'not-older'],
  ])('refuses %s', (_, other, code) => {
    expect(compareVersions(v2, other)).toMatchObject({
      ok: false,
      error: { code },
    });
  });
});
