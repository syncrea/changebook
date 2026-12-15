import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadExample, text } from '@changebook/format/testing';

import { dataLayout, deletedName, DELETED_KEEP_MS } from './layout.js';
import { openBundleStore } from './store.js';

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

  it('reads a version index once for the requests that need it at the same time', async () => {
    const layout = dataLayout(dir);
    const example = loadExample('hello-bundle');
    for (const [path, content] of example)
      await mkdir(join(layout.version('hello', 1), path, '..'), {
        recursive: true,
      }).then(() => writeFile(join(layout.version('hello', 1), path), content));
    await writeFile(
      layout.meta('hello', 1),
      JSON.stringify({
        publishedAt: '2026-12-14T10:00:00.000Z',
        sha256: 'f'.repeat(64),
        size: 1,
        publisher: { name: 'claude@box', kind: 'agent' },
        warnings: [],
      }),
    );
    const store = await openBundleStore(dir);

    const [a, b] = await Promise.all([
      store.versionIndex('hello', 1),
      store.versionIndex('hello', 1),
    ]);
    expect(a).toBeDefined();
    expect(b).toBe(a);
    // Once done, the next request reads the stored index again: nothing stays in memory.
    expect(await store.versionIndex('hello', 1)).not.toBe(a);
    expect(await store.versionIndex('hello', 1)).toEqual(a);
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
