import { indexBundle } from '../index/build.js';
import { buildBundle } from '../testing/build-bundle.js';
import { checkDiagrams, type DiagramParser } from './diagrams.js';

const bundleWith = (diagram: string) =>
  indexBundle(
    buildBundle({
      files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
      walkthrough: `# T\n\n## Publish\n\nText [a](patch:src/a.ts).\n\n\`\`\`mermaid\n${diagram}\n\`\`\`\n`,
    }),
  ).index;

/** A parser that records what it was given and fails on a line ending in an arrow. */
const fakeParser = (): { parse: DiagramParser; seen: string[] } => {
  const seen: string[] = [];
  const parse: DiagramParser = (source) => {
    seen.push(source);
    const line = source.split('\n').findIndex((l) => l.trim().endsWith('-->'));
    return Promise.resolve(
      line === -1
        ? { ok: true }
        : {
            ok: false,
            message: `Parse error on line ${line + 1}:\n...a[x] -->\n----------^\nExpecting 'NODE_STRING', got 'EOF'`,
            line: line + 1,
          },
    );
  };
  return { parse, seen };
};

describe('checkDiagrams (add-plan-phase D8)', () => {
  it('reports a dangling arrow at its walkthrough line, past the click lines removed', async () => {
    const { parse, seen } = fakeParser();
    const index = bundleWith(
      'flowchart LR\n  click a "patch:src/a.ts"\n  a[x] -->',
    );
    expect(seen).toEqual([]);
    expect(await checkDiagrams(index, parse)).toEqual([
      {
        severity: 'error',
        code: 'mermaid-syntax',
        message:
          'the flowchart (block 2 of step publish) does not parse: Parse error on line 2',
        file: 'walkthrough.md',
        line: 10,
        details: {
          place: 'walk:publish/2',
          message: expect.stringContaining('Expecting'),
        },
      },
    ]);
    expect(seen).toEqual(['flowchart LR\n  a[x] -->']);
  });

  it('hands a valid diagram over without its click lines and reports nothing', async () => {
    const { parse, seen } = fakeParser();
    const index = bundleWith(
      'flowchart LR\n  a[x] --> b[y]\n  click a "patch:src/a.ts"\n  click b "patch:src/a.ts#L1"',
    );
    expect(await checkDiagrams(index, parse)).toEqual([]);
    expect(seen).toEqual(['flowchart LR\n  a[x] --> b[y]']);
  });

  it('reports a failure without a line at the diagram', async () => {
    const index = bundleWith('nonsense');
    expect(
      await checkDiagrams(index, () =>
        Promise.resolve({ ok: false, message: 'No diagram type detected' }),
      ),
    ).toEqual([
      expect.objectContaining({
        code: 'mermaid-syntax',
        line: 7,
        message:
          'the nonsense (block 2 of step publish) does not parse: No diagram type detected',
      }),
    ]);
  });

  it('checks nothing in a walkthrough without diagrams', async () => {
    const { parse, seen } = fakeParser();
    expect(await checkDiagrams({}, parse)).toEqual([]);
    expect(seen).toEqual([]);
  });
});
