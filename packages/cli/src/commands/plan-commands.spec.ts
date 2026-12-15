// The CLI's side of add-plan-phase: a plan started with `init --plan`, `phase`, the files bundled for context,
// `refs code --file`, and the Mermaid check, in a throwaway repository.
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readArchive } from '@changebook/format/archive';

import {
  EXAMPLE,
  repository,
  type Repository,
} from '../testing/repo.spec-support.js';

const ID = 'add-name';
const DIR = `.changebook/${ID}`;

let repo: Repository;
afterEach(() => repo.done());

/** `main` with the greeting, and branch `feat/name` with one commit: the OpenSpec change `add-name` only. */
const planRepository = (
  more: Readonly<Record<string, string>> = {},
): Repository => {
  const made = repository();
  made.write(
    'src/greet.ts',
    readFileSync(join(EXAMPLE, 'files/before/src/greet.ts')),
  );
  for (const [path, content] of Object.entries(more)) made.write(path, content);
  made.commit('hello');
  made.git('checkout', '--quiet', '-b', 'feat/name');
  cpSync(
    join(EXAMPLE, 'openspec'),
    join(made.dir, 'openspec/changes/add-name'),
    { recursive: true },
  );
  made.git('add', 'openspec');
  made.commit('plan: add-name');
  return made;
};

const FLOWCHART = [
  '```mermaid',
  'flowchart LR',
  '  argv[argv] --> main[main reads --name] --> greet[greet name]',
  '  click main "code:src/greet.ts#L3-L5"',
  '  click greet "code:src/greet.ts#L1"',
  '```',
].join('\n');

/** A plan walkthrough that links the code it will change. */
const planWalkthrough = (diagram = FLOWCHART): string =>
  [
    '# Greet someone by name: the plan',
    '',
    '`hello` greets only the world; `--name Ada` will greet Ada.',
    '',
    '## The greeting takes a name',
    '',
    '[`greet`](code:src/greet.ts#L1) will get an optional `name` ([requirement](spec:greeting#greet-by-name)).',
    '',
    diagram,
    '',
    '[`main`](code:src/greet.ts#L3-L5) will pass `--name` on ([the decision](openspec:design#d1)).',
    '',
  ].join('\n');

const bundleJson = (): Record<string, unknown> =>
  JSON.parse(repo.read(`${DIR}/bundle.json`)) as Record<string, unknown>;

/** `init --plan`, then the plan walkthrough and a summary. */
const startPlan = async (walkthrough = planWalkthrough()): Promise<void> => {
  const init = await repo.run(['init', '--plan', '--openspec', ID]);
  expect(init.code, init.stderr).toBe(0);
  repo.write(`${DIR}/walkthrough.md`, walkthrough);
  repo.write(
    `${DIR}/bundle.json`,
    JSON.stringify({ ...bundleJson(), summary: 'Greets a name.' }, null, 2),
  );
};

const exists = (path: string): boolean => existsSync(join(repo.dir, path));

describe('init --plan (Starting a plan)', () => {
  it('writes phase plan, and the patch holds the change’s documents', async () => {
    repo = planRepository();
    const init = await repo.run(['init', '--plan', '--openspec', ID]);
    expect(init.code, init.stderr).toBe(0);
    expect(init.stdout).toMatch(/^started \.changebook\/add-name \(plan, /);
    expect(bundleJson()).toMatchObject({ format: 2, phase: 'plan' });
    const paths = (bundleJson()['files'] as { path: string }[]).map(
      (f) => f.path,
    );
    expect(paths).toContain('openspec/changes/add-name/design.md');
    expect(paths.every((p) => p.startsWith('openspec/'))).toBe(true);
  });
});

describe('phase (From plan to build)', () => {
  it('prints the phase, sets it without the server, and refuses another word', async () => {
    repo = planRepository();
    await startPlan();
    expect((await repo.run(['phase'])).stdout).toBe('phase: plan\n');
    const set = await repo.run(['phase', 'build'], {
      env: { CHANGEBOOK_URL: 'http://127.0.0.1:9' },
    });
    expect(set.code, set.stderr).toBe(0);
    expect(set.stdout).toBe(
      'phase: build (the next publish is a build version)\n',
    );
    expect(bundleJson()).toMatchObject({ format: 2, phase: 'build' });
    expect((await repo.run(['phase'])).stdout).toBe('phase: build\n');
    const wrong = await repo.run(['phase', 'done']);
    expect(wrong.code).toBe(2);
    expect(wrong.stderr).toMatch(/done is no phase \(plan or build\)/);
  });

  it('turns a format 1 bundle.json into format 2', async () => {
    repo = planRepository();
    await startPlan();
    const { phase: _phase, ...rest } = bundleJson();
    repo.write(`${DIR}/bundle.json`, JSON.stringify({ ...rest, format: 1 }));
    expect((await repo.run(['phase'])).stdout).toBe('phase: build\n');
    expect((await repo.run(['phase', 'plan'])).code).toBe(0);
    expect(bundleJson()).toMatchObject({ format: 2, phase: 'plan' });
  });
});

describe('files bundled for context', () => {
  it('copies the file a plan links at head, and the reference resolves (A plan links the code it will change)', async () => {
    repo = planRepository();
    await startPlan();
    const check = await repo.run(['check']);
    expect(check.code, check.stdout).toBe(0);
    expect(check.stdout).toMatch(/^context: 1 file \(src\/greet\.ts\)\n/);
    expect(check.stdout).not.toMatch(/error/);
    expect(repo.read(`${DIR}/files/context/src/greet.ts`)).toBe(
      repo.git('show', 'HEAD:src/greet.ts') + '\n',
    );
    const refs = await repo.run(['refs', 'code']);
    expect(refs.stdout).toMatch(
      /^code:src\/greet\.ts +src\/greet\.ts \(unchanged\)$/m,
    );
  });

  it('removes the copy once the build touches the file (The build touches the file)', async () => {
    repo = planRepository();
    await startPlan();
    expect((await repo.run(['check'])).code).toBe(0);
    repo.write(
      'src/greet.ts',
      readFileSync(join(EXAMPLE, 'files/after/src/greet.ts')),
    );
    repo.commit('greet by name');
    const added = await repo.run(['add-patch']);
    expect(added.code, added.stderr).toBe(0);
    expect(added.stdout).toMatch(/^context: 0 files$/m);
    expect(exists(`${DIR}/files/context`)).toBe(false);
    expect(exists(`${DIR}/files/before/src/greet.ts`)).toBe(true);
    expect(exists(`${DIR}/files/after/src/greet.ts`)).toBe(true);
  });

  it('goes into the archive pack writes, printing its line on stderr', async () => {
    repo = planRepository();
    await startPlan();
    const pack = await repo.run(['pack', '--out', 'plan.tar.gz']);
    expect(pack.code, pack.stderr).toBe(0);
    expect(pack.stderr).toMatch(/^context: 1 file \(src\/greet\.ts\)$/m);
    const files = await readArchive(
      readFileSync(join(repo.dir, 'plan.tar.gz')),
    );
    expect(files.ok && files.value.has('files/context/src/greet.ts')).toBe(
      true,
    );
  });

  it('removes a copy no reference names any more', async () => {
    repo = planRepository({ 'src/other.ts': 'export const other = 1;\n' });
    await startPlan(
      `${planWalkthrough()}\nAnd [other](code:src/other.ts#L1).\n`,
    );
    expect((await repo.run(['check'])).stdout).toMatch(
      /^context: 2 files \(src\/greet\.ts, src\/other\.ts\)$/m,
    );
    repo.write(`${DIR}/walkthrough.md`, planWalkthrough());
    expect((await repo.run(['check'])).code).toBe(0);
    expect(exists(`${DIR}/files/context/src/other.ts`)).toBe(false);
    expect(exists(`${DIR}/files/context/src/greet.ts`)).toBe(true);
  });

  it('leaves a path missing at head unresolved, saying so', async () => {
    repo = planRepository();
    await startPlan(
      `${planWalkthrough()}\nA new [module](code:src/name.ts#L1).\n`,
    );
    const check = await repo.run(['check']);
    expect(check.code).toBe(1);
    const head = repo.git('rev-parse', '--short=7', 'HEAD');
    expect(check.stdout).toContain(
      `walkthrough.md:18 error unresolved-reference: code:src/name.ts#L1: src/name.ts is not in the repository at ${head}; a file the plan will create has no lines yet: describe it in words or in the OpenSpec change`,
    );
    expect(exists(`${DIR}/files/context/src/name.ts`)).toBe(false);
  });

  it('warns plan-touches-code when a plan’s patch holds code', async () => {
    repo = planRepository();
    repo.write('src/extra.ts', 'export const extra = 1;\n');
    repo.commit('extra');
    await startPlan();
    const check = await repo.run(['check']);
    expect(check.code).toBe(0);
    expect(check.stdout).toMatch(/warning plan-touches-code: .*src\/extra\.ts/);
  });
});

describe('refs code --file (Finding a function in unchanged code)', () => {
  it('lists every line of a file at head, touched or not, and --match keeps the lines with the text', async () => {
    repo = planRepository();
    await startPlan();
    const all = await repo.run(['refs', 'code', '--file', 'src/greet.ts']);
    expect(all.code, all.stderr).toBe(0);
    expect(all.stdout.split('\n')).toEqual([
      'code:src/greet.ts     src/greet.ts',
      "code:src/greet.ts#L1  export const greet = (): string => 'Hello, world';",
      'code:src/greet.ts#L2  ',
      'code:src/greet.ts#L3  export const main = (): void => {',
      'code:src/greet.ts#L4  console.log(greet());',
      'code:src/greet.ts#L5  };',
      '',
    ]);
    const matched = await repo.run([
      'refs',
      'code',
      '--file',
      'src/greet.ts',
      '--match',
      'export const main',
    ]);
    expect(matched.stdout).toBe(
      'code:src/greet.ts#L3  export const main = (): void => {\n',
    );
    const json = JSON.parse(
      (await repo.run(['refs', 'code', '--file', 'src/greet.ts', '--json']))
        .stdout,
    ) as { ref: string; kind: string }[];
    expect(json[1]).toMatchObject({
      ref: 'code:src/greet.ts#L1',
      kind: 'file-lines',
    });
  });

  it('refuses a path that is not at head, and --match without code --file', async () => {
    repo = planRepository();
    await startPlan();
    const missing = await repo.run(['refs', 'code', '--file', 'src/nope.ts']);
    expect(missing.code).toBe(2);
    expect(missing.stderr).toMatch(
      /src\/nope\.ts is not in the repository at [0-9a-f]{7}/,
    );
    expect((await repo.run(['refs', 'patch', '--match', 'x'])).code).toBe(2);
  });
});

describe('Mermaid syntax', () => {
  it('reports a broken diagram at the walkthrough line of the bracket and exits 1 (A broken diagram)', async () => {
    repo = planRepository();
    const broken = [
      '```mermaid',
      'flowchart LR',
      '  click greet "code:src/greet.ts#L1"',
      '  argv[argv --> greet[greet name]',
      '```',
    ].join('\n');
    await startPlan(planWalkthrough(broken));
    const check = await repo.run(['check']);
    expect(check.code).toBe(1);
    // The fence is line 9; the bracket is on line 12 of the walkthrough.
    expect(check.stdout).toMatch(
      /^walkthrough\.md:12 error mermaid-syntax: the flowchart \(block 2 of step the-greeting-takes-a-name\) does not parse: /m,
    );
  });

  it.each([
    [
      'flowchart',
      'flowchart TD\n  a[Start] --> b{Choice}\n  b -->|yes| c(End)\n  click a "code:src/greet.ts#L1"',
      'flowchart TD\n  a[Start --> b\n  click a "code:src/greet.ts#L1"',
    ],
    [
      'sequence',
      'sequenceDiagram\n  participant A\n  A->>B: hello\n  B-->>A: ok',
      'sequenceDiagram\n  A->>: hello',
    ],
    [
      'state',
      'stateDiagram-v2\n  [*] --> plan\n  plan --> build\n  build --> [*]',
      'stateDiagram-v2\n  [*] --> plan\n  plan --> {',
    ],
    [
      'class',
      'classDiagram\n  class Guard {\n    +check() bool\n  }\n  Guard <|-- Strict\n  click Guard href "code:src/greet.ts#L1"',
      'classDiagram\n  class Guard {\n  Guard <|--',
    ],
  ])(
    'passes a valid %s diagram with click lines, and fails a broken one',
    async (_type, valid, broken) => {
      repo = planRepository();
      await startPlan(planWalkthrough(`\`\`\`mermaid\n${valid}\n\`\`\``));
      const good = await repo.run(['check']);
      expect(good.code, good.stdout).toBe(0);
      expect(good.stdout).not.toMatch(/mermaid-syntax/);
      repo.write(
        `${DIR}/walkthrough.md`,
        planWalkthrough(`\`\`\`mermaid\n${broken}\n\`\`\``),
      );
      const bad = await repo.run(['check']);
      expect(bad.code).toBe(1);
      expect(bad.stdout).toMatch(/error mermaid-syntax: /);
    },
  );

  it('warns mermaid-unchecked and goes on when the parser’s file is missing', async () => {
    repo = planRepository();
    await startPlan();
    const check = await repo.run(['check'], {
      mermaid: join(repo.dir, 'no-such-file.mjs'),
    });
    expect(check.code, check.stdout).toBe(0);
    expect(check.stdout).toMatch(
      /^walkthrough\.md warning mermaid-unchecked: 1 diagram not checked: /m,
    );
  });
});
