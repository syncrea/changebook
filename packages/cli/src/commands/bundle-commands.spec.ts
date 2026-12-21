import {
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

import { readArchive } from '@changebook/format/archive';
import { loadExample, text } from '@changebook/format/testing';

import {
  EXAMPLE,
  exampleRepository,
  finishBundle,
  repository,
  tempDir,
  runIn,
  type Repository,
} from '../testing/repo.spec-support.js';

let repo: Repository;
afterEach(() => repo.done());

const bundleJson = (id: string): Record<string, unknown> =>
  JSON.parse(repo.read(`.changebook/${id}/bundle.json`)) as Record<
    string,
    unknown
  >;

describe('init', () => {
  it('starts a bundle from a branch with an OpenSpec change, and the example walkthrough then passes the checks', async () => {
    repo = exampleRepository();
    const example = loadExample('hello-bundle');
    const exampleJson = JSON.parse(text(example, 'bundle.json')) as Record<
      string,
      unknown
    >;

    const run = await repo.run(['init', '--openspec', 'add-name']);
    expect(run.code, run.stderr).toBe(0);

    const json = bundleJson('add-name');
    expect(json).toMatchObject({
      format: 2,
      phase: 'build',
      id: 'add-name',
      version: 1,
      title: 'greet someone by name',
      repo: { name: 'hello', branch: 'feat/name' },
      base: exampleJson['base'],
      head: exampleJson['head'],
      status: 'in-review',
      openspec: 'add-name',
      files: exampleJson['files'],
    });
    expect(repo.read('.changebook/add-name/changes.patch')).toBe(
      text(example, 'changes.patch'),
    );
    expect(repo.read('.changebook/add-name/files/after/src/greet.ts')).toBe(
      text(example, 'files/after/src/greet.ts'),
    );
    expect(
      repo.read('.changebook/add-name/openspec/specs/greeting/spec.md'),
    ).toBe(text(example, 'openspec/specs/greeting/spec.md'));
    expect(repo.read('.changebook/add-name/walkthrough.md')).toMatch(
      /^# greet someone by name\n[\s\S]*^## The option$/m,
    );
    expect(
      repo.read(repo.git('rev-parse', '--git-path', 'info/exclude')),
    ).toContain('.changebook/\n');
    expect(repo.git('status', '--porcelain', '--', '.changebook')).toBe('');

    expect((await repo.run(['check'])).code).toBe(1); // the summary is still empty
    finishBundle(repo, 'add-name');
    const check = await repo.run(['check']);
    expect(check.code, check.stdout).toBe(0);
    expect(check.stdout).toBe(
      '6 references, 1 diagrams, 1 of 1 files mentioned\n',
    );
  });

  it.each([
    ['outside a repository', 2],
    ['for a bundle that exists', 1],
  ])('refuses %s', async (what, code) => {
    repo = exampleRepository();
    if (what === 'outside a repository') {
      const outside = tempDir();
      onTestFinished(() => rmSync(outside, { recursive: true, force: true }));
      const run = await runIn(outside, ['init', 'x'], repo.env);
      expect(run.stderr).toMatch(/not in a git repository/);
      expect(run.code).toBe(code);
      return;
    }
    expect((await repo.run(['init', 'x'])).code).toBe(0);
    expect((await repo.run(['init', 'x'])).code).toBe(code);
  });
});

describe('add-patch', () => {
  it('drops a file whose last change a new commit removed, from the patch, files/ and the list', async () => {
    repo = exampleRepository();
    repo.git('checkout', '--quiet', 'main');
    repo.write('src/other.ts', 'export const other = 1;\n');
    repo.commit('other');
    repo.git('checkout', '--quiet', 'feat/name');
    repo.git('rebase', '--quiet', 'main');
    repo.write('src/other.ts', 'export const other = 2;\n');
    repo.commit('change other');
    expect((await repo.run(['init', '--openspec', 'add-name'])).code).toBe(0);
    expect(
      existsSync(
        join(repo.dir, '.changebook/add-name/files/after/src/other.ts'),
      ),
    ).toBe(true);

    repo.write('src/other.ts', 'export const other = 1;\n');
    repo.commit('undo other');
    const run = await repo.run(['add-patch']);
    expect(run.code, run.stderr).toBe(0);

    expect(repo.read('.changebook/add-name/changes.patch')).not.toContain(
      'other.ts',
    );
    expect(
      existsSync(
        join(repo.dir, '.changebook/add-name/files/after/src/other.ts'),
      ),
    ).toBe(false);
    expect(
      existsSync(
        join(repo.dir, '.changebook/add-name/files/before/src/other.ts'),
      ),
    ).toBe(false);
    expect(
      (bundleJson('add-name')['files'] as { path: string }[]).map(
        (f) => f.path,
      ),
    ).toEqual(['src/greet.ts']);
    finishBundle(repo, 'add-name');
    expect((await repo.run(['check'])).code).toBe(0);
  });

  it('marks a binary file as omitted and keeps no copy, and warns about uncommitted changes', async () => {
    repo = repository();
    repo.write(
      'docs/logo.png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 0]),
    );
    repo.write('src/a.ts', 'a\n');
    repo.commit('base');
    repo.git('checkout', '--quiet', '-b', 'logo');
    repo.write(
      'docs/logo.png',
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 3, 4, 0]),
    );
    repo.write('src/a.ts', 'b\n');
    repo.commit('new logo');
    repo.write('src/a.ts', 'c\n');

    const run = await repo.run(['init']);
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toMatch(/src\/a\.ts has uncommitted changes/);
    expect(bundleJson('logo')['files']).toContainEqual({
      path: 'docs/logo.png',
      change: 'modified',
      binary: true,
      before: false,
      after: false,
      omitted: 'binary',
    });
    expect(
      existsSync(join(repo.dir, '.changebook/logo/files/after/docs/logo.png')),
    ).toBe(false);
    expect(repo.read('.changebook/logo/files/after/src/a.ts')).toBe('b\n');
  });
});

describe('add-openspec', () => {
  it('copies the newest archived copy of a change and names it', async () => {
    repo = exampleRepository();
    expect((await repo.run(['init', 'hello-name'])).code).toBe(0);
    renameSync(
      join(repo.dir, 'openspec/changes/add-name'),
      join(repo.dir, 'openspec/changes/archive-tmp'),
    );
    repo.write(
      'openspec/changes/archive/2026-11-01-add-name/proposal.md',
      '# Old\n',
    );
    renameSync(
      join(repo.dir, 'openspec/changes/archive-tmp'),
      join(repo.dir, 'openspec/changes/archive/2026-12-01-add-name'),
    );
    repo.write(
      'openspec/changes/archive/2026-12-01-add-name/.openspec.yaml',
      'schema: x\n',
    );

    const run = await repo.run(['add-openspec', 'add-name']);
    expect(run.code, run.stderr).toBe(0);
    expect(run.stderr).toMatch(/left out openspec \.openspec\.yaml/);
    expect(bundleJson('hello-name')['openspec']).toBe('add-name');
    expect(repo.read('.changebook/hello-name/openspec/proposal.md')).toBe(
      readFileSync(join(EXAMPLE, 'openspec/proposal.md'), 'utf8'),
    );
    expect(
      existsSync(
        join(repo.dir, '.changebook/hello-name/openspec/.openspec.yaml'),
      ),
    ).toBe(false);
  });
});

describe('refs, check and pack', () => {
  beforeEach(async () => {
    repo = exampleRepository();
    await repo.run(['init', 'hello-name', '--openspec', 'add-name']);
    finishBundle(repo, 'hello-name');
  });

  it('lists the ranges of added lines of a file, ready to copy', async () => {
    const run = await repo.run(['refs', 'patch', '--file', 'src/greet.ts']);
    expect(run.code).toBe(0);
    expect(run.stdout).toMatch(
      /^patch:src\/greet\.ts#L4-L7 +added: export const main = \(argv: readonly string\[\]\): void => \{$/m,
    );
    expect(run.stdout).toMatch(/^patch:src\/greet\.ts#hunk-1 /m);
    expect(run.stdout).not.toMatch(/old-L/);
    expect(run.stdout).not.toMatch(/^(spec|walk):/m);
  });

  it('lists list items only with --items, and a decision with its options and the recommended one', async () => {
    const design = '.changebook/hello-name/openspec/design.md';
    repo.write(
      design,
      repo.read(design).replace('( ) No, greet', '(*) No, greet'),
    );
    const plain = await repo.run(['refs', 'openspec']);
    expect(plain.code, plain.stderr).toBe(0);
    expect(plain.stdout).not.toContain('~');
    const run = await repo.run(['refs', 'openspec', '--items']);
    expect(run.code, run.stderr).toBe(0);
    expect(run.stdout).toMatch(
      /^openspec:design#open-questions~1 +Item 1 of 'Open Questions': Should an empty name .* · decision: Yes, fall back \| No, greet the empty name \(\*\)$/m,
    );
    expect(run.stdout).toMatch(/^openspec:proposal#what-changes~1 /m);
    const json = JSON.parse(
      (await repo.run(['refs', 'openspec', '--items', '--json'])).stdout,
    ) as { ref: string; options?: unknown }[];
    expect(
      json.find((line) => line.ref === 'openspec:design#open-questions~1'),
    ).toMatchObject({
      kind: 'item',
      options: [
        { id: 'yes-fall-back' },
        { id: 'no-greet-the-empty-name', recommended: true },
      ],
    });
  });

  it('lists rows, messages and notes only with --items, participants and entities always', async () => {
    const walkthrough = '.changebook/hello-name/walkthrough.md';
    repo.write(
      walkthrough,
      `${repo.read(walkthrough)}
## The answers

| Case            | Answer |
| --------------- | ------ |
| Unknown passkey | 404    |

\`\`\`mermaid
sequenceDiagram
  participant P as login page
  P->>api: signature
  Note over P: only once
\`\`\`

\`\`\`mermaid
erDiagram
  CUSTOMER ||--o{ "Delivery Address" : has
\`\`\`
`,
    );
    const lines = async (...flags: readonly string[]) => {
      const run = await repo.run(['refs', 'walk', ...flags]);
      expect(run.code, run.stderr).toBe(0);
      return run.stdout
        .split('\n')
        .filter((line) => /^walk:the-answers\/\d[/~]/.test(line))
        .map((line) => line.replace(/ {2,}/, '  '));
    };
    const boxes = [
      "walk:the-answers/2/P  Participant 'login page'",
      "walk:the-answers/2/api  Participant 'api'",
      "walk:the-answers/3/CUSTOMER  Entity 'CUSTOMER'",
      "walk:the-answers/3/Delivery%20Address  Entity 'Delivery Address'",
    ];
    expect(await lines()).toEqual(boxes);
    expect(await lines('--items')).toEqual([
      "walk:the-answers/1~r1  Row 1 'Unknown passkey' of block 1 of 'The answers'",
      ...boxes.slice(0, 2),
      "walk:the-answers/2~m1  Message 1 'login page → api: signature' of block 2 of 'The answers'",
      "walk:the-answers/2~n1  Note 1 'only once' of block 2 of 'The answers'",
      ...boxes.slice(2),
    ]);
  });

  it('reports a typo in a reference with its line and the closest match, and exits 1', async () => {
    const walkthrough = repo.read('.changebook/hello-name/walkthrough.md');
    repo.write(
      '.changebook/hello-name/walkthrough.md',
      walkthrough.replace(
        'spec:greeting#greet-by-name',
        'spec:greeting#greet-by-nam',
      ),
    );
    const run = await repo.run(['check']);
    expect(run.code).toBe(1);
    expect(run.stdout).toMatch(
      /^walkthrough\.md:8 error unresolved-reference: .*greet-by-name/m,
    );
    const json = await repo.run(['check', '--json']);
    expect(JSON.parse(json.stdout)).toMatchObject({
      passes: false,
      findings: [{ code: 'unresolved-reference', line: 8 }],
    });
    expect((await repo.run(['pack'])).code).toBe(1);
  });

  it('packs the archive without the state file', async () => {
    writeFileSync(
      join(repo.dir, '.changebook/hello-name/.state.json'),
      '{"version":1}',
    );
    const run = await repo.run(['pack']);
    expect(run.code, run.stderr).toBe(0);
    const archive = await readArchive(
      readFileSync(join(repo.dir, 'hello-name-v1.tar.gz')),
    );
    expect(archive.ok && [...archive.value.keys()]).toEqual([
      'bundle.json',
      'changes.patch',
      'files/after/src/greet.ts',
      'files/before/src/greet.ts',
      'openspec/design.md',
      'openspec/proposal.md',
      'openspec/specs/greeting/spec.md',
      'openspec/tasks.md',
      'walkthrough.md',
    ]);
  });
});
