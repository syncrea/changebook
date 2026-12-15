import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { indexBundle, type BundleFiles } from '@changebook/format';
import { packBundle } from '@changebook/format/archive';
import {
  apiPaths,
  bundleDetailSchema,
  bundleListSchema,
  fileDiffAnswerSchema,
  invalidBundleDetailsSchema,
  publishAnswerSchema,
  versionAnswerSchema,
} from '@changebook/format/contract';
import {
  largeBundle,
  largeBundlePath,
  loadExample,
  planBundle,
  text,
  withBundleJson,
  withFiles,
} from '@changebook/format/testing';

import {
  exampleVersion,
  testApp,
  type TestApp,
} from '../../test-app.spec-support.js';
import { serverLimits } from '../../lib/env.js';
import { BUNDLE_STORE, type BundleStore } from './store.js';

const backend = testApp();
const ID = 'hello-name';
const THREAD = 'c_7k2qm4xd9a';

const storeOf = (app: TestApp): BundleStore => app.app.get(BUNDLE_STORE);

/** An open thread on the change, as the comments module would write it. */
const openThread = async (app: TestApp, comment = THREAD): Promise<void> => {
  await storeOf(app).append(ID, {
    type: 'comment',
    author: { name: 'Owner', kind: 'person' },
    comment,
    anchor: { version: 1, target: 'bundle', snapshot: 'x' },
    body: 'Should an empty name fall back too?',
    draft: false,
  });
};

/** Version 2 as the example has it: another patch, a note, and an answer to {@link THREAD}. */
const exampleV2 = (): BundleFiles => loadExample('hello-bundle-v2');

const published = async (
  app: TestApp,
  ...versions: BundleFiles[]
): Promise<void> => {
  for (const files of versions)
    expect((await app.publish(files)).status).toBe(201);
};

const nothingStored = async (
  app: TestApp,
  versions: string[],
): Promise<void> => {
  expect(await readdir(app.config.dataDir + '/tmp')).toEqual([]);
  const dir = join(app.dataDir, 'bundles', ID, 'versions');
  const names = await readdir(dir).catch(() => []);
  expect(names.filter((n) => !n.includes('.')).sort()).toEqual(versions);
};

describe('publishing a version', () => {
  it('stores the first version and lists it with the status it asked for', async () => {
    const app = await backend.start();
    const answer = await app.publish(exampleVersion(1));
    expect(answer.status).toBe(201);
    expect(publishAnswerSchema.parse(answer.body)).toMatchObject({
      id: ID,
      version: 1,
      url: expect.stringMatching(/\/c\/hello-name\/v\/1$/) as unknown,
    });
    const list = bundleListSchema.parse(
      (await app.request('GET', apiPaths.bundles)).body,
    );
    expect(list.bundles).toMatchObject([
      { id: ID, status: 'in-review', latestVersion: 1, openThreads: 0 },
    ]);
    expect(app.events).toEqual([
      { type: 'bundle-created', id: ID },
      { type: 'version-published', id: ID, version: 1 },
    ]);
  });

  it('takes only one of two publishes of the same version, and keeps nothing of the other', async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1), exampleVersion(2));
    const answers = await Promise.all([
      app.publish(exampleVersion(3)),
      app.publish(exampleVersion(3, (j) => ({ ...j, title: 'Another try' }))),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
    const refused = answers.find((a) => a.status === 409);
    expect(refused?.body).toMatchObject({
      code: 'version-conflict',
      details: { latest: 3 },
    });
    await nothingStored(app, ['1', '2', '3']);
  });

  it.each([
    [
      'an unresolved reference',
      () =>
        withFiles(exampleVersion(1), {
          'walkthrough.md': `${text(loadExample('hello-bundle'), 'walkthrough.md')}\nSee [nothing](patch:src/nothing.ts).\n`,
        }),
      400,
      'invalid-bundle',
    ],
    [
      'another id than the path',
      () => exampleVersion(1, (j) => ({ ...j, id: 'other' })),
      400,
      'id-mismatch',
    ],
    [
      'a version that is not the next',
      () => exampleVersion(2),
      409,
      'version-conflict',
    ],
  ])('refuses %s and stores nothing', async (_, files, status, code) => {
    const app = await backend.start();
    const answer = await app.publish(files(), { id: ID });
    expect(answer.status).toBe(status);
    expect(answer.body.code).toBe(code);
    await nothingStored(app, []);
  });

  it("names an invalid bundle's findings in the contract's details", async () => {
    const app = await backend.start();
    const answer = await app.publish(
      withFiles(exampleVersion(1), {
        'walkthrough.md': `${text(loadExample('hello-bundle'), 'walkthrough.md')}\nSee [nothing](patch:src/nothing.ts).\n`,
      }),
      { id: ID },
    );
    const { findings } = invalidBundleDetailsSchema.parse(answer.body.details);
    expect(findings).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        code: 'unresolved-reference',
        file: 'walkthrough.md',
      }),
    );
  });

  it.each([
    ['an unknown comment', false, 'unknown-comment'],
    ['a resolved comment', true, 'comment-not-open'],
  ])('refuses an answer to %s', async (_, resolved, code) => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    if (resolved) {
      await openThread(app);
      await storeOf(app).append(ID, {
        type: 'resolved',
        author: { name: 'Owner', kind: 'person' },
        comment: THREAD,
      });
    }
    const answer = await app.publish(exampleV2());
    expect(answer.status).toBe(422);
    expect(answer.body).toMatchObject({ code, details: { comment: THREAD } });
    await nothingStored(app, ['1']);
  });

  it.each([
    [
      'a body that is not gzip',
      Buffer.from('not an archive'),
      'application/gzip',
      400,
      'invalid-archive',
    ],
    [
      'another media type',
      Buffer.from('{}'),
      'application/octet-stream',
      415,
      'unsupported-media-type',
    ],
    [
      'JSON',
      Buffer.from('{}'),
      'application/json',
      415,
      'unsupported-media-type',
    ],
  ])('refuses %s', async (_, body, type, status, code) => {
    const app = await backend.start();
    const answer = await app.request('POST', apiPaths.versions(ID), {
      body,
      headers: { 'content-type': type },
    });
    expect(answer.status).toBe(status);
    expect(answer.body.code).toBe(code);
    await nothingStored(app, []);
  });

  it("names an invalid bundle's findings in the contract's details", async () => {
    const app = await backend.start();
    const answer = await app.publish(
      withFiles(exampleVersion(1), {
        'walkthrough.md': `${text(loadExample('hello-bundle'), 'walkthrough.md')}\nSee [nothing](patch:src/nothing.ts).\n`,
      }),
      { id: ID },
    );
    const { findings } = invalidBundleDetailsSchema.parse(answer.body.details);
    expect(findings).toContainEqual(
      expect.objectContaining({
        severity: 'error',
        code: 'unresolved-reference',
        file: 'walkthrough.md',
      }),
    );
  });

  it('refuses an archive over the limit with 413', async () => {
    const app = await backend.start({
      config: { limits: serverLimits(0.001) },
    });
    const big = withFiles(exampleVersion(1), {
      'assets/noise.txt': Array.from(
        { length: 4000 },
        (_, i) => `${i * 7919}`,
      ).join(' '),
    });
    const packed = packBundle(big);
    if (!packed.ok) throw new Error(packed.error);
    const answer = await app.request('POST', apiPaths.versions(ID), {
      body: packed.value,
      headers: { 'content-type': 'application/gzip' },
    });
    expect(answer.status).toBe(413);
    expect(answer.body.code).toBe('too-large');
    await nothingStored(app, []);
  });

  it('answers the threads a version addresses, and refuses publishing once merged', async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    await openThread(app);
    expect(
      (await app.request('GET', apiPaths.bundle(ID))).body.openThreads,
    ).toBe(1);
    await published(app, exampleV2());
    expect(
      (await app.request('GET', apiPaths.bundle(ID))).body.openThreads,
    ).toBe(0);

    const merged = await app.request('PATCH', apiPaths.bundle(ID), {
      body: { status: 'merged' },
    });
    expect(bundleDetailSchema.parse(merged.body).status).toBe('merged');
    expect(app.events.at(-1)).toEqual({
      type: 'status-changed',
      id: ID,
      status: 'merged',
    });
    const refused = await app.publish(exampleVersion(3));
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('bundle-closed');
    expect(
      (
        await app.request('PATCH', apiPaths.bundle(ID), {
          body: { status: 'approved' },
        })
      ).status,
    ).toBe(400);
  });
});

describe('recovering after a crash', () => {
  it('lists a version whose log line was lost and resolves what it addressed', async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    await openThread(app);
    await published(app, exampleV2());
    // The crash: the version's folder was renamed into place, its log line never written; a temp folder is left.
    const log = join(app.dataDir, 'bundles', ID, 'log.jsonl');
    const lines = (await readFile(log, 'utf8')).trimEnd().split('\n');
    await writeFile(log, `${lines.slice(0, -1).join('\n')}\n`);
    await writeFile(
      join(app.dataDir, 'bundles', ID, 'versions', '3.meta.json'),
      '{}',
    );
    await mkdir(join(app.dataDir, 'bundles', ID, 'versions', '.tmp-left'));

    const again = await app.restart();
    const detail = bundleDetailSchema.parse(
      (await again.request('GET', apiPaths.bundle(ID))).body,
    );
    expect(detail.versions.map((v) => v.version)).toEqual([1, 2]);
    expect(detail.openThreads).toBe(0);
    const left = await readdir(join(again.dataDir, 'bundles', ID, 'versions'));
    expect(left).not.toContain('3.meta.json');
    expect(left).not.toContain('.tmp-left');
    expect((await again.publish(exampleVersion(3))).status).toBe(201);
  });
});

describe('reading bundles and versions', () => {
  it('serves an old version byte for byte, with the headers of D7, and its archive', async () => {
    const app = await backend.start();
    const v1 = exampleVersion(1);
    await published(app, v1, exampleVersion(2), exampleVersion(3));

    const version = await app.request('GET', apiPaths.version(ID, 1));
    expect(versionAnswerSchema.parse(version.body).bundle.version).toBe(1);

    const file = await app.request(
      'GET',
      apiPaths.versionFile(ID, 1, 'files/after/src/greet.ts'),
    );
    expect(file.status).toBe(200);
    expect(
      file.raw.equals(Buffer.from(v1.get('files/after/src/greet.ts') ?? [])),
    ).toBe(true);
    expect(file.headers).toMatchObject({
      'content-type': 'text/plain; charset=utf-8',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, max-age=31536000, immutable',
    });

    const archive = await app.request('GET', apiPaths.archive(ID, 1));
    const packed = packBundle(v1);
    expect(archive.headers['content-type']).toBe('application/gzip');
    expect(packed.ok && archive.raw.equals(Buffer.from(packed.value))).toBe(
      true,
    );
  });

  it.each([
    '/api/bundles/hello-name/versions/1/files/../../auth.json',
    '/api/bundles/hello-name/versions/1/files/%2e%2e/%2e%2e/log.jsonl',
    '/api/bundles/hello-name/versions/1/files/..%2F1.meta.json',
    '/api/bundles/hello-name/versions/1/files/files',
    '/api/bundles/hello-name/versions/9/files/bundle.json',
    '/api/bundles/..%2Fhello-name/versions/1/files/bundle.json',
  ])('answers 404 for %s', async (url) => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    await writeFile(join(app.dataDir, 'auth.json'), '{}');
    const answer = await app.request('GET', url);
    expect(answer.status).toBe(404);
    expect(answer.body.code).toBe('not-found');
  });

  it('lists open changes by default, the latest update first, and filters by status, repo and text', async () => {
    const app = await backend.start();
    const named = (id: string, repo = 'hello') =>
      withBundleJson(exampleVersion(1), (j) => ({
        ...j,
        id,
        repo: { name: repo },
      }));
    await published(
      app,
      named('first'),
      named('second', 'other'),
      named('third'),
    );
    await app.request('PATCH', apiPaths.bundle('third'), {
      body: { status: 'closed' },
    });

    const ids = async (query: string): Promise<string[]> =>
      bundleListSchema
        .parse((await app.request('GET', `${apiPaths.bundles}${query}`)).body)
        .bundles.map((b) => b.id);
    expect(await ids('')).toEqual(['second', 'first']);
    expect(await ids('?status=all')).toEqual(['third', 'second', 'first']);
    expect(await ids('?status=closed')).toEqual(['third']);
    expect(await ids('?repo=other')).toEqual(['second']);
    expect(await ids('?q=FIR')).toEqual(['first']);
    expect(
      (await app.request('GET', `${apiPaths.bundles}?status=nope`)).status,
    ).toBe(400);
  });

  it("compares two versions with the later one's note and answers", async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    await openThread(app);
    await published(app, exampleV2());

    const answer = await app.request(
      'GET',
      `${apiPaths.compare(ID)}?from=1&to=2`,
    );
    expect(answer.status).toBe(200);
    expect(answer.body.files).toMatchObject([
      { path: 'src/greet.ts', status: 'changed' },
    ]);
    expect(answer.body.notes).toMatchObject([
      {
        version: 2,
        versionNote: expect.any(String) as unknown,
        addresses: [{ comment: THREAD }],
      },
    ]);
    expect(
      (await app.request('GET', `${apiPaths.compare(ID)}?from=2&to=1`)).body
        .code,
    ).toBe('not-older');
  });
});

describe('a version by its files (lean-version-index)', () => {
  it('answers a version without its file texts: a summary of each file', async () => {
    const app = await backend.start();
    const v1 = exampleVersion(1);
    await published(app, v1);

    const answer = versionAnswerSchema.parse(
      (await app.request('GET', apiPaths.version(ID, 1))).body,
    );
    expect(answer.index).toEqual(indexBundle(v1).index);
    expect(answer.index.files.map((f) => f.path)).toEqual(['src/greet.ts']);
    expect(answer.index).not.toHaveProperty('patch');
    expect(answer.index).not.toHaveProperty('contents');
    const after = text(v1, 'files/after/src/greet.ts');
    expect(JSON.stringify(answer)).not.toContain(after.trim());
  });

  it("answers one file's diff, the same as in the whole parsed patch, cached for good", async () => {
    const app = await backend.start();
    const v2 = exampleV2();
    await published(app, exampleVersion(1));
    await openThread(app);
    await published(app, v2);

    const answer = await app.request(
      'GET',
      apiPaths.versionDiff(ID, 2, 'src/greet.ts'),
    );
    expect(answer.status).toBe(200);
    expect(answer.headers['cache-control']).toBe(
      'private, max-age=31536000, immutable',
    );
    expect(fileDiffAnswerSchema.parse(answer.body)).toEqual({
      path: 'src/greet.ts',
      diff: indexBundle(v2).parts('src/greet.ts')?.diff,
    });
  });

  it.each([
    [
      'a file the version does not touch',
      apiPaths.versionDiff(ID, 1, 'src/other.ts'),
    ],
    [
      'a file that is only bundled',
      apiPaths.versionDiff(ID, 1, 'files/after/src/greet.ts'),
    ],
    [
      'a path out of the folder',
      '/api/bundles/hello-name/versions/1/diff/../../auth.json',
    ],
    [
      'a version that is not there',
      apiPaths.versionDiff(ID, 9, 'src/greet.ts'),
    ],
  ])('answers 404 for the diff of %s', async (_, url) => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    const answer = await app.request('GET', url);
    expect(answer.status).toBe(404);
    expect(answer.body.code).toBe('not-found');
  });

  it('compares two versions of 2 000 files by reading the contents of only the 10 that differ', async () => {
    const app = await backend.start();
    const differs = new Set(
      Array.from({ length: 10 }, (_, i) => largeBundlePath(i * 199)),
    );
    await published(
      app,
      largeBundle({ files: 2000, lines: 5 }),
      largeBundle({
        files: 2000,
        lines: 5,
        version: 2,
        edit: (path, content) =>
          differs.has(path) ? `${content}// edited\n` : content,
      }),
    );
    const store = storeOf(app);
    const lazy = store.lazyContents.bind(store);
    const read: string[] = [];
    vi.spyOn(store, 'lazyContents').mockImplementation(async (id, n) => {
      const parts = await lazy(id, n);
      return (
        parts &&
        ((path: string) => {
          read.push(path);
          return parts(path);
        })
      );
    });

    const answer = await app.request(
      'GET',
      `${apiPaths.compare('a-large-change')}?from=1&to=2`,
    );
    expect(answer.status).toBe(200);
    expect(answer.body.files).toHaveLength(2000);
    const changed = (answer.body.files as { path: string; status: string }[])
      .filter((f) => f.status === 'changed')
      .map((f) => f.path);
    expect(new Set(changed)).toEqual(differs);
    // Both versions' contents of each differing file, and nothing else.
    expect(read).toHaveLength(20);
    expect(new Set(read)).toEqual(differs);
  });
});

describe('the phase of a change', () => {
  const PLAN = 'add-name';
  const summaryOf = async (app: TestApp) =>
    bundleDetailSchema.parse(
      (await app.request('GET', apiPaths.bundle(PLAN))).body,
    );

  it('shows an approved plan: status approved, phase plan, approvedVersion 1', async () => {
    const app = await backend.start();
    await published(app, planBundle());
    expect(
      (
        await app.request('POST', apiPaths.reviews(PLAN), {
          as: 'owner',
          body: { version: 1, verdict: 'approve' },
        })
      ).status,
    ).toBe(201);
    expect(await summaryOf(app)).toMatchObject({
      status: 'approved',
      phase: 'plan',
      approvedVersion: 1,
      versions: [{ version: 1, phase: 'plan' }],
    });
    const list = bundleListSchema.parse(
      (await app.request('GET', `${apiPaths.bundles}?status=all`)).body,
    );
    expect(list.bundles).toMatchObject([{ id: PLAN, phase: 'plan' }]);
  });

  it('shows the build that follows: in review, phase build, version 1 still a plan', async () => {
    const app = await backend.start();
    await published(app, planBundle());
    await app.request('POST', apiPaths.reviews(PLAN), {
      as: 'owner',
      body: { version: 1, verdict: 'approve' },
    });
    await published(
      app,
      planBundle({
        version: 2,
        json: { phase: 'build', versionNote: 'The build.' },
      }),
    );
    const detail = await summaryOf(app);
    expect(detail).toMatchObject({ status: 'in-review', phase: 'build' });
    expect(detail.versions.map((v) => [v.version, v.phase])).toEqual([
      [1, 'plan'],
      [2, 'build'],
    ]);
  });

  it('reads a format 1 version as a build', async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    const detail = bundleDetailSchema.parse(
      (await app.request('GET', apiPaths.bundle(ID))).body,
    );
    expect(detail.phase).toBe('build');
    expect(detail.versions[0]?.phase).toBe('build');
  });
});

describe('deleting a change', () => {
  it('moves it aside, frees the id and announces it', async () => {
    const app = await backend.start();
    await published(app, exampleVersion(1));
    const answer = await app.request(
      'DELETE',
      `${apiPaths.bundle(ID)}?confirm=${ID}`,
    );
    expect(answer.status).toBe(204);
    expect(
      (await app.request('GET', `${apiPaths.bundles}?status=all`)).body.bundles,
    ).toEqual([]);
    expect((await app.request('GET', apiPaths.version(ID, 1))).status).toBe(
      404,
    );
    expect(app.events.at(-1)).toEqual({ type: 'bundle-deleted', id: ID });
    expect(await readdir(join(app.dataDir, 'deleted'))).toEqual([
      expect.stringMatching(/^hello-name-\d{8}T\d{9}Z$/),
    ]);
    expect((await app.publish(exampleVersion(1))).status).toBe(201);
  });

  it.each(['?confirm=hello', ''])(
    'refuses a wrong confirmation (%s) and changes nothing',
    async (query) => {
      const app = await backend.start();
      await published(app, exampleVersion(1));
      const answer = await app.request(
        'DELETE',
        `${apiPaths.bundle(ID)}${query}`,
      );
      expect(answer.status).toBe(400);
      expect(answer.body.code).toBe('confirm-mismatch');
      expect((await app.request('GET', apiPaths.bundle(ID))).status).toBe(200);
    },
  );
});
