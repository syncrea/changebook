import { contentPath } from '../index/resolve.js';
import { loadPatchFixture, text } from '../testing/examples.js';
import { applyHunks } from './apply.js';
import { parsePatch, unquotePath, type PatchFile } from './parse.js';

const fixture = loadPatchFixture();
const patch = parsePatch(text(fixture, 'changes.patch'));
const file = (path: string): PatchFile => {
  const found = patch.files.find((f) => f.path === path);
  if (found === undefined) throw new Error(`no ${path}`);
  return found;
};
/** The fixture keeps the sides under before/ and after/ instead of files/before and files/after. */
const side = (f: PatchFile, which: 'old' | 'new'): string | undefined => {
  const path = contentPath(f, which).replace(/^files\//, '');
  return fixture.has(path) ? text(fixture, path) : undefined;
};

describe('parsePatch on real git output', () => {
  it('reads every file without problems', () => {
    expect(patch.problems).toEqual([]);
    expect(patch.files.map((f) => [f.path, f.change, f.binary])).toEqual([
      ['crlf.txt', 'modified', false],
      ['logo.png', 'modified', true],
      ['no-newline.txt', 'modified', false],
      ['script.sh', 'modified', false],
      ['späce.ts', 'modified', false],
      ['src/added.ts', 'added', false],
      ['src/copied.ts', 'added', false],
      ['src/deleted.ts', 'deleted', false],
      ['src/modified.ts', 'modified', false],
      ['src/old-login.ts', 'renamed', false],
    ]);
  });

  it('reads renames, modes and counts', () => {
    expect(file('src/old-login.ts')).toMatchObject({
      oldPath: 'src/login.ts',
      similarity: 94,
      additions: 1,
      deletions: 1,
    });
    expect(file('script.sh')).toMatchObject({
      oldMode: '100644',
      newMode: '100755',
      hunks: [],
    });
    expect(file('src/modified.ts')).toMatchObject({
      additions: 2,
      deletions: 2,
    });
    expect(file('src/modified.ts').hunks.map((h) => h.section)).toEqual([
      '',
      'line 21',
    ]);
  });

  it('marks the line without a newline at the end', () => {
    const lines = file('no-newline.txt').hunks[0]?.lines ?? [];
    expect(lines.at(-1)).toMatchObject({
      kind: 'add',
      text: 'c',
      noNewline: true,
    });
  });

  it("gives back every text file's after-content byte for byte, CRLF and missing newlines included", () => {
    for (const f of patch.files.filter((x) => !x.binary)) {
      const applied = applyHunks(side(f, 'old') ?? '', f);
      expect(applied, f.path).toEqual({
        ok: true,
        value: side(f, 'new') ?? '',
      });
    }
  });
});

describe('parsePatch', () => {
  it('unquotes C-quoted paths', () => {
    expect(unquotePath('"a/sp\\303\\244ce.ts"')).toBe('a/späce.ts');
    expect(unquotePath('"a/tab\\there\\"q\\"\\\\"')).toBe('a/tab\there"q"\\');
    const parsed = parsePatch(
      'diff --git "a/sp\\303\\244ce.ts" "b/sp\\303\\244ce.ts"\nindex 1..2 100644\nBinary files "a/sp\\303\\244ce.ts" and "b/sp\\303\\244ce.ts" differ\n',
    );
    expect(parsed.files[0]?.path).toBe('späce.ts');
  });

  it('numbers the lines of a hunk on both sides', () => {
    const parsed = parsePatch(
      [
        'diff --git a/x b/x',
        '--- a/x',
        '+++ b/x',
        '@@ -10,4 +10,5 @@',
        ' ten',
        '-eleven',
        '+11',
        '+11b',
        ' twelve',
        ' thirteen',
        '',
      ].join('\n'),
    );
    const lines = parsed.files[0]?.hunks[0]?.lines ?? [];
    expect(lines.map((l) => [l.kind, l.oldLine, l.newLine])).toEqual([
      ['context', 10, 10],
      ['del', 11, undefined],
      ['add', undefined, 11],
      ['add', undefined, 12],
      ['context', 12, 13],
      ['context', 13, 14],
    ]);
  });

  it('reads copies and unrenamed paths with spaces', () => {
    const parsed = parsePatch(
      [
        'diff --git a/src/a.ts b/src/b.ts',
        'similarity index 100%',
        'copy from src/a.ts',
        'copy to src/b.ts',
        'diff --git a/my file.ts b/my file.ts',
        'old mode 100644',
        'new mode 100755',
        '',
      ].join('\n'),
    );
    expect(parsed.files.map((f) => [f.path, f.oldPath, f.change])).toEqual([
      ['src/b.ts', 'src/a.ts', 'copied'],
      ['my file.ts', undefined, 'modified'],
    ]);
  });

  it('reports what it cannot read instead of throwing', () => {
    const parsed = parsePatch(
      'hello\ndiff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n a\n',
    );
    expect(parsed.problems.map((p) => p.line)).toEqual([1, 5]);
  });
});

describe('applyHunks', () => {
  it('says where the before-content differs from the patch', () => {
    const f = file('src/modified.ts');
    const before = side(f, 'old')?.replace('line 3\n', 'line three\n') ?? '';
    expect(applyHunks(before, f)).toMatchObject({
      ok: false,
      error: { line: 3 },
    });
  });
});
