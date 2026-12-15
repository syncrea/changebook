import {
  compareVersions,
  type BlockChange,
  type Comparison,
} from '@changebook/format';
import type { RequestFailure } from '../../data/request';

import { seedChanges, sourceOf } from '../../data/mock/mock-data';
import {
  compareFailure,
  filesOf,
  interVersionFile,
  notesOf,
  pickerEntries,
  specOf,
  stepsOf,
  textParts,
  textPieces,
} from './compare-view';

const PLACE = { id: 'hello-name', from: 1, to: 2 };

/** The example bundles' comparison of v1 and v2 (`hello-name`, the second version answers one thread). */
const example = () => {
  const hello = seedChanges().find((c) => c.id === 'hello-name');
  if (hello === undefined) throw new Error('no hello-name in the mock');
  const [v1, v2] = hello.versions;
  if (v1 === undefined || v2 === undefined) throw new Error('two versions');
  const result = compareVersions(
    sourceOf(v1),
    sourceOf(v2),
    hello.versions.map((v) => v.bundle),
  );
  if (!result.ok) throw new Error(result.error.message);
  return { comparison: result.value, hello };
};

describe('the compare page’s view', () => {
  it('shows a round of feedback: the note, the answered thread with its reply, the file and the new paragraph', () => {
    const { comparison, hello } = example();
    const versions = hello.versions.map((v) => ({
      version: v.bundle.version,
      publishedAt: v.meta.publishedAt,
      publisher: v.meta.publisher.name,
      title: v.bundle.title,
      addresses: [],
      base: v.bundle.base,
      head: v.bundle.head,
      files: 1,
      additions: 0,
      deletions: 0,
      warnings: 0,
    }));

    const [note] = notesOf(comparison, versions, hello.threads);
    expect(note?.version).toBe(2);
    expect(note?.note).toEqual([
      { kind: 'text', text: 'An empty name falls back to the world as well.' },
    ]);
    const [answered] = note?.answered ?? [];
    expect(answered?.remark).toEqual([
      {
        kind: 'text',
        text: 'Should an empty name fall back to the world too?',
      },
    ]);
    expect(answered?.open).toBe(false);
    expect(answered?.link?.commands).toEqual(['/c', 'hello-name', 'v', 1]);
    expect(answered?.reply).toContainEqual({
      kind: 'ref',
      text: 'the fallback',
      link: {
        commands: ['/c', 'hello-name', 'v', 2],
        queryParams: { tab: 'changes', at: 'patch:src/greet.ts#L2' },
      },
    });

    const files = filesOf(comparison);
    expect(files.changed).toMatchObject([
      { path: 'src/greet.ts', status: 'changed', additions: 1, deletions: 1 },
    ]);
    expect(files.changed[0]?.link.queryParams).toEqual({
      tab: 'changes',
      at: 'patch:src/greet.ts',
    });

    const steps = stepsOf(comparison);
    expect(steps.changed).toHaveLength(1);
    expect(steps.changed[0]?.parts.map((p) => p.kind)).toEqual([
      'same',
      'added',
    ]);
    expect(steps.unchanged.length).toBeGreaterThan(0);
    // Version 2 answers the design's open question (the example's decision).
    expect(specOf(comparison).changed.map((row) => row.key)).toEqual([
      'openspec:design',
    ]);
  });

  it('marks the words of a changed block, and shows a block rewritten as removed and added', () => {
    const changes: BlockChange[] = [
      { op: 'equal', texts: ['Intro.'] },
      {
        op: 'removed',
        texts: ['Greets the world by name.', 'Old words entirely.'],
      },
      {
        op: 'added',
        texts: ['Greets the whole world by name.', 'Nothing alike here.'],
      },
    ];
    const parts = textParts(changes, PLACE);
    expect(parts.map((p) => p.kind)).toEqual([
      'same',
      'changed',
      'removed',
      'added',
    ]);
    const changed = parts[1];
    expect(
      changed?.kind === 'changed'
        ? changed.words.filter((w) => w.op !== 'equal')
        : [],
    ).toEqual([{ op: 'added', text: 'whole ' }]);
  });

  it('links references into the version and keeps only the words of any other link', () => {
    expect(
      textPieces(
        'See [it](walk:first/1), [docs](https://example.org), [x](javascript:alert(1)) and `code`.',
        'hello-name',
        3,
      ),
    ).toEqual([
      { kind: 'text', text: 'See ' },
      {
        kind: 'ref',
        text: 'it',
        link: {
          commands: ['/c', 'hello-name', 'v', 3],
          queryParams: { at: 'walk:first/1' },
        },
      },
      { kind: 'text', text: ', ' },
      { kind: 'url', text: 'docs', href: 'https://example.org' },
      { kind: 'text', text: ', ' },
      { kind: 'text', text: 'x' },
      { kind: 'text', text: ') and ' },
      { kind: 'code', text: 'code' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('shows changed requirements instead of their whole delta spec again', () => {
    const comparison: Comparison = {
      id: 'hello-name',
      from: 1,
      to: 2,
      baseChanged: false,
      files: [],
      steps: [],
      notes: [],
      openspec: [
        { ref: 'openspec:design', status: 'unchanged' },
        { ref: 'spec:greeting', status: 'changed', hunks: [] },
        { ref: 'spec:greeting#by-name', status: 'changed', hunks: [] },
        { ref: 'spec:farewell', status: 'added' },
        { ref: 'spec:farewell#bye', status: 'added' },
      ],
    };
    const spec = specOf(comparison);
    expect(spec.changed.map((r) => r.key)).toEqual([
      'spec:greeting#by-name',
      'spec:farewell',
    ]);
    expect(spec.changed.map((r) => r.title)).toEqual([
      'greeting › by-name',
      'farewell/spec.md',
    ]);
    expect(spec.unchanged).toEqual(['design.md']);
  });

  it('offers only earlier-to-later pairs in the pickers', () => {
    const versions = [1, 2, 3].map((version) => ({
      version,
      publishedAt: '2026-12-14T10:00:00Z',
      publisher: 'claude@buildbox',
      title: 'Greet',
      addresses: [],
      base: 'b',
      head: 'h',
      files: 1,
      additions: 0,
      deletions: 0,
      warnings: 0,
    }));
    const from = pickerEntries('hello-name', versions, 1, 2, 'from');
    const to = pickerEntries('hello-name', versions, 1, 2, 'to');
    expect(from.map((e) => [e.version, e.link])).toEqual([
      [3, null],
      [2, null],
      [1, ['/c', 'hello-name', 'compare', 1, 2]],
    ]);
    expect(to.map((e) => [e.version, e.link])).toEqual([
      [3, ['/c', 'hello-name', 'compare', 1, 3]],
      [2, ['/c', 'hello-name', 'compare', 1, 2]],
      [1, null],
    ]);
  });

  it('says why there is no comparison, and offers the other way round', () => {
    const refused = (code: string, status = 400): RequestFailure => ({
      kind: 'refused',
      status,
      code,
      message: 'no',
    });
    expect(compareFailure(null, true, 1, 2)).toBeNull();
    expect(compareFailure(refused('not-older'), true, 3, 2)).toMatchObject({
      title: 'v3 is not older than v2.',
      swapped: true,
    });
    expect(compareFailure(refused('not-found', 404), true, 1, 9)?.title).toBe(
      'There is no such change or version.',
    );
    expect(compareFailure(null, false, Number.NaN, 2)?.swapped).toBe(false);
  });

  it('numbers the lines of a file’s diff between versions for the shared diff view', () => {
    const file = interVersionFile({
      path: 'src/a.ts',
      status: 'changed',
      binary: false,
      additions: 1,
      deletions: 1,
      link: { commands: [], queryParams: {} },
      hunks: [
        {
          oldStart: 4,
          oldLines: 2,
          newStart: 4,
          newLines: 2,
          lines: [' keep', '-old', '+new', '\\ No newline at end of file'],
        },
      ],
    });
    expect(file.hunks[0]?.header).toBe('@@ -4,2 +4,2 @@');
    expect(file.hunks[0]?.lines).toEqual([
      { kind: 'context', text: 'keep', oldLine: 4, newLine: 4 },
      { kind: 'del', text: 'old', oldLine: 5 },
      { kind: 'add', text: 'new', newLine: 5, noNewline: true },
    ]);
  });
});
