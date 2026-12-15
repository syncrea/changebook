// Makes examples/hello-bundle and examples/hello-bundle-v2 (format 1, add-bundle-format "Worked example") and
// examples/hello-plan and examples/hello-plan-v2 (format 2, the same change as plan and build, add-plan-phase D11)
// from throwaway git repositories, so their patches are real git output. Then runs the built CLI's `check` on both
// plan examples in their repository. Run: node scripts/make-example.mjs
import { execFileSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

import { DIFF_ARGS, repository, writeOut } from './git-fixture.mjs';

const ROOT = join(import.meta.dirname, '..');

const BEFORE = `export const greet = (): string => 'Hello, world';

export const main = (): void => {
  console.log(greet());
};
`;
const AFTER_V1 = `export const greet = (name?: string): string =>
  \`Hello, \${name ?? 'world'}\`;

export const main = (argv: readonly string[]): void => {
  const index = argv.indexOf('--name');
  const name = index === -1 ? undefined : argv[index + 1];
  console.log(greet(name));
};
`;
const AFTER_V2 = AFTER_V1.replace("name ?? 'world'", "name || 'world'");

const WALKTHROUGH_V1 = `# Greet someone by name

\`hello\` greeted only the world. Now \`--name Ada\` greets Ada; without it, nothing changes.

## First the greeting takes a name

[\`greet\`](patch:src/greet.ts#L1-L2) gets an optional \`name\` and falls back to \`world\`, so every caller
that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

## Then the command line passes it on

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
\`\`\`

[\`main\`](patch:src/greet.ts#L4-L8) looks for \`--name\` and hands the next argument on. A missing value
after \`--name\` gives \`undefined\`, so \`greet\` still says "Hello, world" (see
[the decision](openspec:design#d1)).
`;
const WALKTHROUGH_V2 = WALKTHROUGH_V1.replace(
  '## Then the command line',
  `An empty name (\`--name ""\`) falls back as well, as asked ([the fallback](patch:src/greet.ts#L2)).

## Then the command line`,
);

const OPENSPEC = {
  'proposal.md': `# Proposal: greet someone by name

## Why

\`hello\` can only greet the world.

## What Changes

- \`hello --name <name>\` greets that name.
`,
  'design.md': `# Design: greet someone by name

## Decisions

### D1 A missing value falls back

\`--name\` without a value greets the world, as if no name was given.

## Open Questions

- Should an empty name (\`--name ""\`) fall back to the world too?
  - ( ) Yes, fall back
  - ( ) No, greet the empty name
`,
  'tasks.md': `# Tasks

## 1. The option

- [x] 1.1 \`greet\` takes an optional name.
- [x] 1.2 \`main\` reads \`--name\`.
`,
  'specs/greeting/spec.md': `## ADDED Requirements

### Requirement: Greet by name

\`hello --name <name>\` SHALL greet that name; without it, it SHALL greet the world.

#### Scenario: A name

- **WHEN** \`hello --name Ada\` runs
- **THEN** it prints \`Hello, Ada\`

#### Scenario: No name

- **WHEN** \`hello\` runs
- **THEN** it prints \`Hello, world\`
`,
};

// Version 2 answers the open question: the item is rewritten as decided, its options removed.
const OPENSPEC_V2 = {
  ...OPENSPEC,
  'design.md': OPENSPEC['design.md'].replace(
    /- Should an empty name[\s\S]*$/,
    '- Decided: an empty name falls back to the world too.\n',
  ),
};

const numstat = (repo, base, head) =>
  Object.fromEntries(
    repo
      .git('diff', '--numstat', base, head)
      .toString()
      .trim()
      .split('\n')
      .map((line) => {
        const [additions, deletions, path] = line.split('\t');
        return [
          path,
          { additions: Number(additions), deletions: Number(deletions) },
        ];
      }),
  );

const writeBundle = (
  repo,
  folder,
  { base, head, version, walkthrough, openspec, extra },
) => {
  const out = join(ROOT, 'examples', folder);
  rmSync(out, { recursive: true, force: true });
  const path = 'src/greet.ts';
  const counts = numstat(repo, base, head)[path];
  const bundle = {
    format: 1,
    id: 'hello-name',
    version,
    title: 'Greet someone by name',
    summary:
      '`hello --name Ada` greets Ada; without `--name` it still greets the world.',
    repo: { name: 'hello', branch: 'feat/name' },
    base,
    head,
    author: 'claude (example session)',
    status: 'in-review',
    openspec: 'add-name',
    createdAt: `2026-12-14T10:0${version}:00Z`,
    ...extra,
    files: [
      {
        path,
        change: 'modified',
        ...counts,
        binary: false,
        before: true,
        after: true,
      },
    ],
    tool: { name: 'changebook', version: '0.1.0' },
  };
  writeOut(join(out, 'bundle.json'), `${JSON.stringify(bundle, null, 2)}\n`);
  writeOut(join(out, 'walkthrough.md'), walkthrough);
  writeOut(join(out, 'changes.patch'), repo.git(...DIFF_ARGS, base, head));
  writeOut(join(out, 'files/before', path), repo.show(base, path));
  writeOut(join(out, 'files/after', path), repo.show(head, path));
  for (const [name, text] of Object.entries(openspec))
    writeOut(join(out, 'openspec', name), text);
};

const repo = repository();
try {
  repo.write('src/greet.ts', BEFORE);
  const base = repo.commit('hello');
  repo.write('src/greet.ts', AFTER_V1);
  const head1 = repo.commit('greet by name');
  repo.write('src/greet.ts', AFTER_V2);
  const head2 = repo.commit('an empty name falls back too');
  writeBundle(repo, 'hello-bundle', {
    base,
    head: head1,
    version: 1,
    walkthrough: WALKTHROUGH_V1,
    openspec: OPENSPEC,
    extra: {},
  });
  writeBundle(repo, 'hello-bundle-v2', {
    base,
    head: head2,
    version: 2,
    walkthrough: WALKTHROUGH_V2,
    openspec: OPENSPEC_V2,
    extra: {
      versionNote: 'An empty name falls back to the world as well.',
      addresses: [
        {
          comment: 'c_7k2qm4xd9a',
          reply:
            'Done: an empty name falls back too ([the fallback](patch:src/greet.ts#L2)).',
        },
      ],
    },
  });
} finally {
  repo.done();
}

// The hello change as a plan and its build (add-plan-phase D11): commit `hello` (the base, the same as above),
// `plan: add-name` (the OpenSpec change only), `greet by name` (the code; the design's question decided).

const PLAN_OPENSPEC = {
  ...OPENSPEC,
  'design.md': `# Design: greet someone by name

## Decisions

### D1 A missing value falls back

\`--name\` without a value greets the world, as if no name was given: a script that passes an unset variable
keeps working.

## Open Questions

- Should an empty name (\`--name ""\`) fall back to the world too? I'd fall back: an empty value is almost always a
  script passing an unset variable.
  - (\\*) Yes, fall back
  - ( ) No, greet the empty name
`,
  'tasks.md': `# Tasks

## 1. The option

- [ ] 1.1 \`greet\` takes an optional name.
- [ ] 1.2 \`main\` reads \`--name\`.
`,
};

const BUILD_OPENSPEC = {
  ...PLAN_OPENSPEC,
  'design.md': PLAN_OPENSPEC['design.md'].replace(
    /- Should an empty name[\s\S]*$/,
    '- Decided: an empty name falls back to the world too.\n',
  ),
  'tasks.md': PLAN_OPENSPEC['tasks.md'].replaceAll('- [ ]', '- [x]'),
};

const PLAN_WALKTHROUGH = `# Greet someone by name: the plan

\`hello\` greets only the world. The plan: \`hello --name Ada\` greets Ada, and without \`--name\` nothing changes.

## The greeting takes an optional name

[\`greet\`](code:src/greet.ts#L1) takes no argument today. It will take an optional \`name\` and fall back to
\`world\`, so every caller that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

What this rejects: a second function \`greetName\`. Two ways to greet, and every caller would have to pick one.

## The command line passes it on

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "code:src/greet.ts#L3-L5"
  click greet "code:src/greet.ts#L1"
\`\`\`

[\`main\`](code:src/greet.ts#L3-L5) will take \`argv\`, look for \`--name\` and hand the next argument to \`greet\`.

What this rejects: an argument parser library. One flag does not need a dependency.

## A missing value falls back

\`--name\` without a value greets the world, as if no name was given ([the decision](openspec:design#d1)): a
script that passes an unset variable keeps working.

What this rejects: an error for a missing value. It would break such scripts for a greeting.

## Open questions

- Should an empty name (\`--name ""\`) fall back to the world too ([in the design](openspec:design#open-questions))?
  I'd fall back: an empty value is almost always a script passing an unset variable, as in the step before.
  - (\\*) Yes, fall back
  - ( ) No, greet the empty name

## How it will be verified

- By hand: \`hello\`, \`hello --name Ada\`, \`hello --name\` and \`hello --name ""\`.
- The [tasks](openspec:tasks) are ticked when both parts are built.
`;

const BUILD_WALKTHROUGH = `# Greet someone by name

\`hello\` greeted only the world. Now \`hello --name Ada\` greets Ada, and without \`--name\` nothing changes. Built
as planned; the open question was decided as recommended.

## The greeting takes an optional name

[\`greet\`](patch:src/greet.ts#L1-L2) takes an optional \`name\` and falls back to \`world\`, so every caller that
passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

What this rejects: a second function \`greetName\`. Two ways to greet, and every caller would have to pick one.

## The command line passes it on

\`\`\`mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
\`\`\`

[\`main\`](patch:src/greet.ts#L4-L8) takes \`argv\`, looks for \`--name\` and hands the next argument to \`greet\`.

What this rejects: an argument parser library. One flag does not need a dependency.

## A missing value falls back

\`--name\` without a value greets the world, as if no name was given ([the decision](openspec:design#d1)): the
next argument is \`undefined\`, and [\`greet\`](patch:src/greet.ts#L2) falls back.

What this rejects: an error for a missing value. It would break such scripts for a greeting.

## Open questions

- Decided: an empty name (\`--name ""\`) falls back to the world too, as recommended: \`||\` instead of \`??\` in
  [the fallback](patch:src/greet.ts#L2).

## How it was verified

- By hand: \`hello\`, \`hello --name Ada\`, \`hello --name\` and \`hello --name ""\` print what the
  [requirement](spec:greeting#greet-by-name) says.
- The [tasks](openspec:tasks) are ticked.
`;

const CHANGE_FOLDER = 'openspec/changes/add-name';

const existsAt = (repo, rev, path) =>
  repo.git('ls-tree', '--name-only', rev, '--', path).length > 0;

const writePlanBundle = (
  repo,
  folder,
  { base, head, version, phase, walkthrough, openspec, context, extra },
) => {
  const out = join(ROOT, 'examples', folder);
  rmSync(out, { recursive: true, force: true });
  const touched = Object.keys(numstat(repo, base, head)).sort();
  const bundle = {
    format: 2,
    phase,
    id: 'add-name',
    version,
    title: 'Greet someone by name',
    summary:
      '`hello --name Ada` greets Ada; without `--name` it still greets the world.',
    repo: { name: 'hello', branch: 'feat/name' },
    base,
    head,
    author: 'claude (example session)',
    status: 'in-review',
    openspec: 'add-name',
    createdAt: `2026-12-15T10:0${version}:00Z`,
    ...extra,
    files: touched.map((path) => {
      const before = existsAt(repo, base, path);
      return {
        path,
        change: before ? 'modified' : 'added',
        ...numstat(repo, base, head)[path],
        binary: false,
        before,
        after: true,
      };
    }),
    tool: { name: 'changebook', version: '0.2.0' },
  };
  writeOut(join(out, 'bundle.json'), `${JSON.stringify(bundle, null, 2)}\n`);
  writeOut(join(out, 'walkthrough.md'), walkthrough);
  writeOut(join(out, 'changes.patch'), repo.git(...DIFF_ARGS, base, head));
  for (const { path, before } of bundle.files) {
    if (before)
      writeOut(join(out, 'files/before', path), repo.show(base, path));
    writeOut(join(out, 'files/after', path), repo.show(head, path));
  }
  for (const path of context)
    writeOut(join(out, 'files/context', path), repo.show(head, path));
  for (const [name, text] of Object.entries(openspec))
    writeOut(join(out, 'openspec', name), text);
  return out;
};

/** Runs the built CLI's `check` on an example in the repository it was made from (tasks 5.3). */
const cliCheck = (repo, example) => {
  const folder = join(repo.dir, '.changebook', 'add-name');
  rmSync(folder, { recursive: true, force: true });
  cpSync(example, folder, { recursive: true });
  try {
    const out = execFileSync(
      process.execPath,
      [join(ROOT, 'plugin/bin/changebook'), 'check'],
      { cwd: repo.dir, stdio: 'pipe', encoding: 'utf8' },
    );
    process.stdout.write(`${join('examples', basename(example))}: ${out}`);
  } catch (error) {
    throw new Error(
      `changebook check failed for ${example}:\n${error.stdout}${error.stderr}`,
      { cause: error },
    );
  }
};

const planRepo = repository();
try {
  planRepo.write('src/greet.ts', BEFORE);
  const base = planRepo.commit('hello');
  for (const [name, text] of Object.entries(PLAN_OPENSPEC))
    planRepo.write(join(CHANGE_FOLDER, name), text);
  const planHead = planRepo.commit('plan: add-name');
  planRepo.write('src/greet.ts', AFTER_V2);
  for (const [name, text] of Object.entries(BUILD_OPENSPEC))
    planRepo.write(join(CHANGE_FOLDER, name), text);
  const buildHead = planRepo.commit('greet by name');
  const plan = writePlanBundle(planRepo, 'hello-plan', {
    base,
    head: planHead,
    version: 1,
    phase: 'plan',
    walkthrough: PLAN_WALKTHROUGH,
    openspec: PLAN_OPENSPEC,
    context: ['src/greet.ts'],
    extra: {},
  });
  const build = writePlanBundle(planRepo, 'hello-plan-v2', {
    base,
    head: buildHead,
    version: 2,
    phase: 'build',
    walkthrough: BUILD_WALKTHROUGH,
    openspec: BUILD_OPENSPEC,
    context: [],
    extra: {
      versionNote:
        'Built as planned; an empty name falls back to the world, as recommended.',
    },
  });
  planRepo.write('.git/info/exclude', '.changebook/\n');
  cliCheck(planRepo, plan);
  cliCheck(planRepo, build);
} finally {
  planRepo.done();
}
