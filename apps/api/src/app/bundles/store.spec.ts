import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  INDEX_VERSION,
  indexBundle,
  type BundleFiles,
  type VersionIndex,
} from '@changebook/format';
import { buildBundle, loadExample, text } from '@changebook/format/testing';

import { dataLayout, deletedName, DELETED_KEEP_MS } from './layout.js';
import { openBundleStore, SKELETON_CACHE } from './store.js';

describe('the bundle store', () => {
  let dir = '';
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'changebook-store-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('removes deleted changes 30 days after their deletion, at start', async () => {
    const now = new Date('2026-12-14T10:00:00Z');
    const layout = dataLayout(dir);
    const old = deletedName('old', new Date(now.getTime() - DELETED_KEEP_MS));
    const recent = deletedName(
      'recent',
      new Date(now.getTime() - DELETED_KEEP_MS + 60_000),
    );
    for (const name of [old, recent, 'put-here-by-hand'])
      await mkdir(join(layout.deleted, name), { recursive: true });

    await openBundleStore(dir, { now: () => now });
    expect((await readdir(layout.deleted)).sort()).toEqual([
      'put-here-by-hand',
      recent,
    ]);
  });

  /** Writes a version folder and its metadata as a publish leaves them, without the index. */
  const writeVersion = async (
    id: string,
    n: number,
    files: BundleFiles,
  ): Promise<void> => {
    const layout = dataLayout(dir);
    for (const [path, content] of files) {
      const target = join(layout.version(id, n), path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    await writeFile(
      layout.meta(id, n),
      JSON.stringify({
        publishedAt: '2026-12-14T10:00:00.000Z',
        sha256: 'f'.repeat(64),
        size: 1,
        publisher: { name: 'claude@box', kind: 'agent' },
        warnings: [],
      }),
    );
  };

  it('reads a version index once for the requests that need it at the same time, then keeps it', async () => {
    await writeVersion('hello', 1, loadExample('hello-bundle'));
    const store = await openBundleStore(dir);

    const [a, b] = await Promise.all([
      store.versionIndex('hello', 1),
      store.versionIndex('hello', 1),
    ]);
    expect(a).toBeDefined();
    expect(b).toBe(a);
    expect(await store.versionIndex('hello', 1)).toBe(a);
  });

  it(`keeps the last ${SKELETON_CACHE} indexes used, no more`, async () => {
    const versions = SKELETON_CACHE + 1;
    for (let n = 1; n <= versions; n++)
      await writeVersion(
        'many',
        n,
        buildBundle({
          id: 'many',
          version: n,
          files: { 'src/a.ts': { after: `export const a = ${n};\n` } },
          walkthrough: '# Many\n',
        }),
      );
    const store = await openBundleStore(dir);
    const first = await store.versionIndex('many', 1);
    const second = await store.versionIndex('many', 2);
    for (let n = 3; n <= versions; n++) await store.versionIndex('many', n);
    // Version 1 was used longest ago and left; version 2 is still kept.
    expect(await store.versionIndex('many', 2)).toBe(second);
    const again = await store.versionIndex('many', 1);
    expect(again).not.toBe(first);
    expect(again).toEqual(first);
  });

  it('rebuilds an index of version 4 with its table rows, messages and notes, and stores it', async () => {
    const layout = dataLayout(dir);
    const files = buildBundle({
      id: 'parts',
      files: { 'src/a.ts': { after: 'new\n' } },
      walkthrough:
        '# Parts\n\n| Case | Answer |\n| --- | --- |\n| gone | 410 |\n\n```mermaid\nsequenceDiagram\n  P->>api: name\n  Note over P: once\n```\n',
    });
    await writeVersion('parts', 1, files);
    // As the indexer of version 4 wrote it: the same skeleton, without what it did not know.
    const { index: current } = indexBundle(files);
    await writeFile(
      layout.index('parts', 1),
      JSON.stringify({
        ...current,
        indexVersion: 4,
        targets: current.targets.filter(
          (t) => !['row', 'message', 'note'].includes(t.kind),
        ),
      }),
    );
    const store = await openBundleStore(dir);

    const index = await store.versionIndex('parts', 1);
    expect(index?.indexVersion).toBe(INDEX_VERSION);
    expect(index?.targets.map((t) => t.ref)).toEqual(
      expect.arrayContaining([
        'walk:intro/1~r1',
        'walk:intro/2~m1',
        'walk:intro/2~n1',
      ]),
    );
    const stored = JSON.parse(
      await readFile(layout.index('parts', 1), 'utf8'),
    ) as VersionIndex;
    expect(stored).toEqual(index);
  });

  it('rebuilds an index of version 3 as a skeleton and stores it', async () => {
    const layout = dataLayout(dir);
    await writeVersion('hello', 1, loadExample('hello-bundle'));
    await writeFile(
      layout.index('hello', 1),
      JSON.stringify({ indexVersion: 3, patch: [], targets: [] }),
    );
    const store = await openBundleStore(dir);

    const index = await store.versionIndex('hello', 1);
    expect(index?.indexVersion).toBe(INDEX_VERSION);
    expect(index?.files.length).toBeGreaterThan(0);
    expect(index).not.toHaveProperty('patch');
    const stored = JSON.parse(
      await readFile(layout.index('hello', 1), 'utf8'),
    ) as VersionIndex;
    expect(stored).toEqual(index);
  });

  it("reads a file's diff by its byte range and its contents from the folder", async () => {
    const files = buildBundle({
      id: 'parts',
      files: {
        'src/a.ts': { before: 'a\nb\nc\n', after: 'a\nB\nc\n' },
        'src/b.ts': { after: 'new\n' },
        'src/c.ts': { before: 'gone\n' },
      },
      context: { 'src/d.ts': 'context\n' },
      walkthrough: '# Parts\n\nSee [d](code:src/d.ts#L1).\n',
    });
    await writeVersion('parts', 1, files);
    const store = await openBundleStore(dir);
    const { parts: expected } = indexBundle(files);
    const paths = ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts'];

    const parts = await store.fileParts('parts', 1, paths);
    for (const path of paths) {
      expect(parts?.(path)).toEqual(expected(path));
      expect(parts?.(path)).toBeDefined();
    }
    // Only the files asked for are read.
    const one = await store.fileParts('parts', 1, ['src/a.ts']);
    expect(one?.('src/b.ts')).toBeUndefined();
    expect(await store.fileParts('parts', 2, ['src/a.ts'])).toBeUndefined();
    const lazy = await store.lazyContents('parts', 1);
    expect(lazy?.('src/a.ts')?.contents).toEqual(
      expected('src/a.ts')?.contents,
    );
  });

  it('starts with 1 000 bundles within its time budget', async () => {
    const layout = dataLayout(dir);
    const json = JSON.parse(
      text(loadExample('hello-bundle'), 'bundle.json'),
    ) as Record<string, unknown>;
    const meta = JSON.stringify({
      publishedAt: '2026-12-14T10:00:00.000Z',
      sha256: 'f'.repeat(64),
      size: 1,
      publisher: { name: 'claude@box', kind: 'agent' },
      warnings: [],
    });
    const ids = Array.from({ length: 1000 }, (_, i) => `bundle-${i}`);
    await Promise.all(
      ids.map(async (id, i) => {
        await mkdir(layout.version(id, 1), { recursive: true });
        await writeFile(
          join(layout.version(id, 1), 'bundle.json'),
          JSON.stringify({ ...json, id }),
        );
        await writeFile(layout.meta(id, 1), meta);
        // Half of them lost the log line of their version and are repaired at start.
        if (i % 2 === 0)
          await writeFile(
            layout.log(id),
            `${JSON.stringify({ id: 'e_1', at: '2026-12-14T10:00:00.000Z', author: { name: 'claude@box', kind: 'agent' }, type: 'version-published', version: 1, status: 'in-review', addresses: [] })}\n`,
          );
      }),
    );

    const started = performance.now();
    const store = await openBundleStore(dir);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(store.list()).toHaveLength(1000);
    expect(store.list().every((r) => r.state.status === 'in-review')).toBe(
      true,
    );
  });
});
