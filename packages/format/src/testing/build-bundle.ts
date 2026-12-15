import { structuredPatch } from 'diff';

import { filesFromTexts, type BundleFiles } from '../files.js';
import { contextPath } from '../index/resolve.js';
import {
  FORMAT,
  type BundleFile,
  type BundleJson,
  type Phase,
} from '../schema/bundle.js';

/** A touched text file of a bundle made in memory: its content before and after (`undefined`: added, deleted). */
export interface FileChange {
  readonly before?: string;
  readonly after?: string;
  /** The path before a rename. */
  readonly from?: string;
}

/** What {@link buildBundle} makes a bundle of. */
export interface BundleSpec {
  readonly files: Readonly<Record<string, FileChange>>;
  readonly walkthrough: string;
  readonly version?: number;
  readonly id?: string;
  readonly base?: string;
  /** The version's phase (format 2); `build` when not given. */
  readonly phase?: Phase;
  /** Files the story refers to that the patch does not touch, by path (bundled under `files/context/`). */
  readonly context?: Readonly<Record<string, string>>;
  /** More files of the bundle (`openspec/…`, `assets/…`), as text or bytes. */
  readonly extra?: Readonly<Record<string, string | Uint8Array>>;
  /** Fields of `bundle.json` to set or replace (`format: 1` with `phase: undefined` makes a format 1 bundle). */
  readonly json?: Readonly<Record<string, unknown>>;
}

const gitHunks = (path: string, before: string, after: string): string =>
  structuredPatch(path, path, before, after, undefined, undefined, {
    context: 3,
  })
    .hunks.map((h) => {
      const range = (start: number, count: number): string =>
        `${start}${count === 1 ? '' : `,${count}`}`;
      return [
        `@@ -${range(h.oldLines === 0 ? h.oldStart - 1 : h.oldStart, h.oldLines)} +${range(h.newLines === 0 ? h.newStart - 1 : h.newStart, h.newLines)} @@`,
        ...h.lines,
      ].join('\n');
    })
    .join('\n');

const countLines = (hunks: string, marker: '+' | '-'): number =>
  hunks
    .split('\n')
    .filter(
      (line) =>
        line.startsWith(marker) &&
        !line.startsWith(`${marker}${marker}${marker} `),
    ).length;

/**
 * Builds a valid bundle in memory from file contents and a walkthrough: a git-style patch, `files/`, and a
 * `bundle.json` whose file list matches. For specs that need variants of a bundle beyond the examples.
 */
export const buildBundle = (spec: BundleSpec): BundleFiles => {
  const texts: Record<string, string | Uint8Array> = {
    'walkthrough.md': spec.walkthrough,
    ...spec.extra,
  };
  const patch: string[] = [];
  const entries: BundleFile[] = [];
  for (const [path, change] of Object.entries(spec.files).sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const oldPath = change.from ?? path;
    const kind =
      change.before === undefined
        ? 'added'
        : change.after === undefined
          ? 'deleted'
          : change.from !== undefined
            ? 'renamed'
            : 'modified';
    const hunks = gitHunks(path, change.before ?? '', change.after ?? '');
    patch.push(
      [
        `diff --git a/${oldPath} b/${path}`,
        ...(kind === 'added'
          ? ['new file mode 100644']
          : kind === 'deleted'
            ? ['deleted file mode 100644']
            : []),
        ...(kind === 'renamed'
          ? [`rename from ${oldPath}`, `rename to ${path}`]
          : []),
        `--- ${kind === 'added' ? '/dev/null' : `a/${oldPath}`}`,
        `+++ ${kind === 'deleted' ? '/dev/null' : `b/${path}`}`,
        hunks,
      ].join('\n'),
    );
    if (change.before !== undefined)
      texts[`files/before/${oldPath}`] = change.before;
    if (change.after !== undefined) texts[`files/after/${path}`] = change.after;
    entries.push({
      path,
      ...(kind === 'renamed' ? { oldPath } : {}),
      change: kind,
      additions: countLines(hunks, '+'),
      deletions: countLines(hunks, '-'),
      binary: false,
      before: change.before !== undefined,
      after: change.after !== undefined,
    });
  }
  for (const [path, content] of Object.entries(spec.context ?? {}))
    texts[contextPath(path)] = content;
  texts['changes.patch'] = `${patch.join('\n')}\n`;
  const version = spec.version ?? 1;
  const bundle: BundleJson = {
    format: FORMAT,
    phase: spec.phase ?? 'build',
    id: spec.id ?? 'made-in-memory',
    version,
    title: 'A change made in memory',
    summary: 'For a spec.',
    repo: { name: 'product' },
    base: spec.base ?? 'a'.repeat(40),
    head: 'b'.repeat(40),
    author: 'a spec',
    status: 'in-review',
    createdAt: '2026-12-14T10:00:00Z',
    ...(version >= 2 ? { versionNote: `Version ${version}.` } : {}),
    files: entries,
    tool: { name: 'changebook', version: '0.1.0' },
  };
  texts['bundle.json'] = JSON.stringify({ ...bundle, ...spec.json }, null, 2);
  return filesFromTexts(texts);
};

/** Lines `<word> 1` to `<word> n`, each with a newline. */
export const numberedLines = (n: number, word = 'line'): string =>
  Array.from({ length: n }, (_, i) => `${word} ${i + 1}\n`).join('');

/** The unchanged file {@link planBundle} refers to: 5 lines. */
export const PLAN_CONTEXT_FILE = `export const greet = (): string => 'Hello, world';

export const main = (): void => {
  console.log(greet());
};
`;

const PLAN_DESIGN = `# Design: greet someone by name

## Decisions

### D1 greet takes an optional name

\`greet(name?)\` falls back to the world, so every caller keeps its output.

## Open Questions

- Should an empty name fall back to the world too?
  - (*) Yes, fall back
  - ( ) No, greet the empty name
`;

const PLAN_WALKTHROUGH = `# Greet someone by name: the plan

\`hello\` greets only the world. The plan: \`--name Ada\` greets Ada.

## greet takes an optional name

[\`greet\`](code:src/greet.ts#L1) will take an optional \`name\` and fall back to the world
([the decision](openspec:design#d1)).

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "code:src/greet.ts#L3-L5"
  click greet "code:src/greet.ts#L1"
\`\`\`
`;

/**
 * A valid plan (format 2, `phase: plan`, add-plan-phase D1, D4) made in memory: its patch adds only the OpenSpec
 * change's design (`openspec/changes/add-name/design.md`), and its walkthrough links the unchanged
 * `src/greet.ts`, bundled under `files/context/`. It passes the checks without findings. For the specs of every
 * package that need a plan.
 */
export const planBundle = (
  spec: Partial<Omit<BundleSpec, 'phase'>> = {},
): BundleFiles =>
  buildBundle({
    id: 'add-name',
    files: {
      'openspec/changes/add-name/design.md': { after: PLAN_DESIGN },
    },
    walkthrough: PLAN_WALKTHROUGH,
    ...spec,
    phase: 'plan',
    context: spec.context ?? { 'src/greet.ts': PLAN_CONTEXT_FILE },
    extra: { 'openspec/design.md': PLAN_DESIGN, ...spec.extra },
    json: { openspec: 'add-name', ...spec.json },
  });

/** What {@link largeBundle} makes. */
export interface LargeBundleSpec {
  /** The number of touched files. */
  readonly files: number;
  /** The lines of each file. */
  readonly lines: number;
  readonly version?: number;
  /** `added` (the default): new files of `lines` lines; `modified`: every tenth line of each file changes. */
  readonly change?: 'added' | 'modified';
  /** Changes the content of some files in this version (a later version of the same change). */
  readonly edit?: (path: string, content: string) => string;
}

/** The path of the i-th file of {@link largeBundle} (from 0). */
export const largeBundlePath = (i: number): string =>
  `src/module-${String(i).padStart(4, '0')}.ts`;

const codeLine = (file: number, line: number, variant = ''): string =>
  `export const value${line}${variant} = compute(${line}, 'module ${file}');\n`;

/**
 * A large valid bundle made in memory (lean-version-index): `files` touched TypeScript files of `lines` lines of
 * code each, and a walkthrough that refers to the first and the last. For specs of what must hold up at the
 * limits (the size of the skeleton, reading and placing by file).
 */
export const largeBundle = (spec: LargeBundleSpec): BundleFiles => {
  const files: Record<string, FileChange> = {};
  for (let i = 0; i < spec.files; i++) {
    const path = largeBundlePath(i);
    const lines = Array.from({ length: spec.lines }, (_, j) => j + 1);
    const before = lines.map((j) => codeLine(i, j)).join('');
    const after = lines
      .map((j) => codeLine(i, j, j % 10 === 0 ? 'Changed' : ''))
      .join('');
    const final = spec.change === 'modified' ? after : before;
    files[path] = {
      ...(spec.change === 'modified' ? { before } : {}),
      after: spec.edit === undefined ? final : spec.edit(path, final),
    };
  }
  const first = largeBundlePath(0);
  const last = largeBundlePath(spec.files - 1);
  return buildBundle({
    id: 'a-large-change',
    ...(spec.version === undefined ? {} : { version: spec.version }),
    files,
    walkthrough: [
      '# A large change',
      '',
      `It touches ${spec.files} files.`,
      '',
      '## The first and the last',
      '',
      `[The first](patch:${first}) and [the last](code:${last}#L1).`,
      '',
      '```mermaid',
      'flowchart LR',
      '  first[the first] --> last[the last]',
      `  click first "code:${first}#L1"`,
      '```',
      '',
    ].join('\n'),
  });
};
