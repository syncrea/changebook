import { contextPath, type BundleJson } from '@changebook/format';

import examples from './example-bundles.json';

/** What a plan of the mock is made of (add-plan-phase D1, D4): its texts, its OpenSpec change and its context. */
export interface PlanSpec {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly branch: string;
  readonly createdAt: string;
  /** The OpenSpec change's documents the plan adds, by name (`proposal`, `design`). */
  readonly documents: Readonly<Record<string, string>>;
  readonly walkthrough: string;
  /** Files the walkthrough refers to that the plan does not touch, by path (bundled under `files/context/`). */
  readonly context: Readonly<Record<string, string>>;
}

const linesOf = (text: string): readonly string[] => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/** The git diff of a file the plan adds. */
const addedFile = (path: string, text: string): string => {
  const lines = linesOf(text);
  return [
    `diff --git a/${path} b/${path}`,
    'new file mode 100644',
    `index 0000000000000000000000000000000000000000..${'1'.repeat(40)}`,
    '--- /dev/null',
    `+++ b/${path}`,
    `@@ -0,0 +1${lines.length === 1 ? '' : `,${lines.length}`} @@`,
    ...lines.map((line) => `+${line}`),
  ].join('\n');
};

/**
 * The texts of a plan bundle (format 2, `phase: plan`): a patch that adds only the OpenSpec change's documents
 * under `openspec/changes/<id>/`, those documents under `openspec/` too, the walkthrough, and the code it refers
 * to under `files/context/`. For mock plans beyond the example's (`examples/hello-plan`).
 */
export const planTexts = (spec: PlanSpec): Record<string, string> => {
  const texts: Record<string, string> = { 'walkthrough.md': spec.walkthrough };
  const patch: string[] = [];
  const files: BundleJson['files'] = [];
  for (const [name, text] of Object.entries(spec.documents)) {
    const path = `openspec/changes/${spec.id}/${name}.md`;
    patch.push(addedFile(path, text));
    texts[`files/after/${path}`] = text;
    texts[`openspec/${name}.md`] = text;
    files.push({
      path,
      change: 'added',
      additions: linesOf(text).length,
      deletions: 0,
      binary: false,
      before: false,
      after: true,
    });
  }
  for (const [path, text] of Object.entries(spec.context))
    texts[contextPath(path)] = text;
  texts['changes.patch'] = `${patch.join('\n')}\n`;
  const bundle: BundleJson = {
    format: 2,
    phase: 'plan',
    id: spec.id,
    version: 1,
    title: spec.title,
    summary: spec.summary,
    repo: { name: 'hello', branch: spec.branch },
    base: '70b23c0cb2aa138a1845820254e440dc823aef42',
    head: '5e1f0c3a9d7b4e2f8a6c1d0b3e9f7a5c2d4b6e8f',
    author: 'claude (example session)',
    status: 'in-review',
    openspec: spec.id,
    createdAt: spec.createdAt,
    files,
    tool: { name: 'changebook', version: '0.2.0' },
  };
  texts['bundle.json'] = JSON.stringify(bundle, null, 2);
  return texts;
};

/** `src/greet.ts` once it greets by name (the example's second version). */
const GREET_NAMED = examples['hello-bundle-v2']['files/after/src/greet.ts'];

/** A plan in review on its own: `--shout`, referring to the unchanged `src/greet.ts`. */
export const SHOUT_PLAN: PlanSpec = {
  id: 'greet-shout',
  title: 'Shout the greeting with --shout',
  summary: '`hello --shout` greets in capitals; the plan, before any code.',
  branch: 'cb/greet-shout',
  createdAt: '2026-12-14T11:00:00Z',
  documents: {
    proposal: `# Proposal: shout the greeting

## Why

Some terminals are loud places; \`hello\` should be able to keep up.

## What Changes

- \`hello --shout\` greets in capitals, with or without \`--name\`.
`,
    design: `# Design: shout the greeting

## Decisions

### D1 greet takes a shout option

\`greet(name, { shout })\` upper-cases the whole greeting, so a name is shouted too.

### D2 main reads the flag like --name

\`main\` looks for \`--shout\` the way it looks for \`--name\`: anywhere in the arguments.

## Open Questions

- Should \`--shout\` add an exclamation mark too? I recommend it, it reads as a shout.
  - ( ) Capitals only
  - (*) Capitals and an exclamation mark
`,
  },
  walkthrough: `# Shout the greeting: the plan

\`hello --name Ada\` greets Ada politely. The plan: \`hello --shout\` says it in capitals. Nothing is built
yet; this is what will change, and where.

## greet learns to shout

[\`greet\`](code:src/greet.ts#L1-L2) builds the greeting today. It will take an options object with \`shout\`
and upper-case what it returns ([the decision](openspec:design#d1)), so every caller that passes nothing
keeps its output.

## main reads the flag

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads --shout] --> greet[greet name, shout]
  click main "code:src/greet.ts#L4-L8"
  click greet "code:src/greet.ts#L1-L2"
\`\`\`

[\`main\`](code:src/greet.ts#L4-L8) already finds \`--name\` in the arguments; it will find \`--shout\` the
same way ([D2](openspec:design#d2)).
`,
  context: { 'src/greet.ts': GREET_NAMED },
};
