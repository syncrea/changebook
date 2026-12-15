// @vitest-environment jsdom
import { checkBundle, filesFromTexts, indexBundle } from './index.js';

/** The example's files, bundled as text by Vite: no `node:fs` in this spec. */
const EXAMPLE = import.meta.glob<string>(
  '../../../examples/hello-bundle/**/*',
  { query: '?raw', import: 'default', eager: true },
);
/** The library's own sources, to see what the root entry can reach. */
const SOURCES = import.meta.glob<string>(
  ['./**/*.ts', '!./**/*.spec.ts', '!./archive/**', '!./testing/**'],
  { query: '?raw', import: 'default', eager: true },
);

/** The packages the root entry may import: pure JavaScript that runs in a browser. */
const BROWSER_PACKAGES = ['zod', 'marked', 'diff'];

describe('the root entry in a browser', () => {
  it('indexes and checks the example in jsdom', () => {
    expect('document' in globalThis).toBe(true);
    const files = filesFromTexts(
      Object.fromEntries(
        Object.entries(EXAMPLE).map(([path, content]) => [
          path.replace(/^.*examples\/hello-bundle\//, ''),
          content,
        ]),
      ),
    );
    expect(
      indexBundle(files).index.refs.every((use) => use.target !== undefined),
    ).toBe(true);
    expect(checkBundle(files)).toEqual([]);
  });

  it('imports no Node module and no package but the browser-safe ones', () => {
    const imports = Object.entries(SOURCES).flatMap(([file, source]) =>
      [...source.matchAll(/^(?:import|export)\s[^'"]*?from\s+'([^']+)'/gm)].map(
        (match) => [file, match[1] ?? ''] as const,
      ),
    );
    expect(imports.length).toBeGreaterThan(20);
    const outside = imports.filter(
      ([, from]) => !from.startsWith('.') && !BROWSER_PACKAGES.includes(from),
    );
    expect(outside).toEqual([]);
  });

  it('imports zod as a namespace, so a browser bundle leaves out its other locales', () => {
    const named = Object.entries(SOURCES)
      .filter(([, source]) =>
        /^import\s+\{[^}]*\bz\b[^}]*\}\s+from\s+'zod'/m.test(source),
      )
      .map(([file]) => file);
    expect(named).toEqual([]);
  });

  it('keeps the contract entry to zod, so the first load of the web leaves out marked and diff', () => {
    const reached = new Set<string>();
    const packages = new Set<string>();
    const visit = (file: string): void => {
      if (reached.has(file)) return;
      reached.add(file);
      const source = SOURCES[file];
      if (source === undefined) throw new Error(`no source ${file}`);
      for (const match of source.matchAll(
        /^(?:import|export)\s(?!type\s)[^'"]*?from\s+'([^']+)'/gm,
      )) {
        const from = match[1] ?? '';
        if (!from.startsWith('.')) packages.add(from);
        else
          visit(
            new URL(
              from.replace(/\.js$/, '.ts'),
              `file:///src/${file.slice(2)}`,
            ).pathname.replace(/^\/src\//, './'),
          );
      }
    };
    visit('./contract/index.ts');
    expect(reached.size).toBeGreaterThan(5);
    expect([...packages]).toEqual(['zod']);
  });
});
