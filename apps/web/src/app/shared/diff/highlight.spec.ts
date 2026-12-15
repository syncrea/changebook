import {
  highlightLines,
  languageOf,
  MAX_HIGHLIGHT_LINES,
  tokensByLine,
} from './highlight';

describe('syntax colours', () => {
  it('carries a scope open across line breaks into the next line and reads entities as text', () => {
    const html =
      '<span class="hljs-comment">/** a\n * &lt;b&gt; &amp; c\n */</span>\n<span class="hljs-keyword">const</span> x = <span class="hljs-string">&#x27;y&#x27;</span>;';
    expect(tokensByLine(html)).toEqual([
      [['/** a', 'text-syn-com italic']],
      [[' * <b> & c', 'text-syn-com italic']],
      [[' */', 'text-syn-com italic']],
      [
        ['const', 'text-syn-kw'],
        [' x = ', ''],
        ["'y'", 'text-syn-str'],
        [';', ''],
      ],
    ]);
  });

  it('gives an unlisted scope inside a listed one the outer colour', () => {
    expect(
      tokensByLine(
        '<span class="hljs-string">`a<span class="hljs-subst">${b}</span>`</span>',
      ),
    ).toEqual([
      [
        ['`a', 'text-syn-str'],
        ['${b}', 'text-syn-str'],
        ['`', 'text-syn-str'],
      ],
    ]);
  });

  it.each([
    ['src/a.ts', 'typescript'],
    ['src/App.TSX', 'typescript'],
    ['deploy/Dockerfile', 'dockerfile'],
    ['README', undefined],
    ['.env', undefined],
    ['data.bin', undefined],
  ])('picks the language of %s', (path, language) => {
    expect(languageOf(path)).toBe(language);
  });

  it('colours a TypeScript file line by line, keeping every character', async () => {
    const text = "const a = 'x';\n// done";
    const lines = await highlightLines(text, 'a.ts');
    expect(lines?.map((line) => line.map((t) => t[0]).join(''))).toEqual(
      text.split('\n'),
    );
    expect(lines?.[0]?.[0]).toEqual(['const', 'text-syn-kw']);
  });

  it('leaves files of unknown languages and huge files plain', async () => {
    expect(await highlightLines('x', 'notes.unknown')).toBeNull();
    expect(
      await highlightLines('x\n'.repeat(MAX_HIGHLIGHT_LINES), 'a.ts'),
    ).toBeNull();
  });
});
