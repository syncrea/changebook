import { TestBed } from '@angular/core/testing';

import { FilePartsStore, fileLoad } from './file-parts.store';
import { MOCK_SERVER, provideMockApi } from './mock/mock-api';
import { SHOUT_PLAN } from './mock/plan-bundles';
import { API_FETCH } from './transport';
import { VersionStore } from './version.store';

describe('the file parts store', () => {
  /** The store over the mock, with every request it sends; `refuse` answers 503 for URLs that hold it. */
  const setUp = () => {
    const sent: string[] = [];
    const refused = new Set<string>();
    TestBed.configureTestingModule({
      providers: [
        VersionStore,
        FilePartsStore,
        ...provideMockApi({ signedIn: true }),
        {
          provide: API_FETCH,
          useFactory: () => {
            const server = TestBed.inject(MOCK_SERVER);
            return (input: string, init?: RequestInit) => {
              const url = input;
              sent.push(url);
              return [...refused].some((part) => url.includes(part))
                ? Promise.resolve(new Response(null, { status: 503 }))
                : server.fetch(input, init);
            };
          },
        },
      ],
    });
    const fileRequests = () =>
      sent.filter((url) => /\/(diff|files)\//.test(url));
    return {
      version: TestBed.inject(VersionStore),
      store: TestBed.inject(FilePartsStore),
      fileRequests,
      refused,
    };
  };

  it('fetches a touched file once: its diff and both contents, shared by loads on the way and after', async () => {
    const { version, store, fileRequests } = setUp();
    await version.open('hello-name', 2);
    expect(fileLoad(store.files(), 'src/greet.ts')).toBe('loading');
    const [first, second] = await Promise.all([
      store.load('src/greet.ts'),
      store.load('src/greet.ts'),
    ]);
    expect([first, second, await store.load('src/greet.ts')]).toEqual([
      true,
      true,
      true,
    ]);
    expect(fileRequests().sort()).toEqual([
      '/api/bundles/hello-name/versions/2/diff/src/greet.ts',
      '/api/bundles/hello-name/versions/2/files/files/after/src/greet.ts',
      '/api/bundles/hello-name/versions/2/files/files/before/src/greet.ts',
    ]);
    const part = store.files().parts('src/greet.ts');
    expect(part?.diff?.path).toBe('src/greet.ts');
    expect(part?.contents?.new).toContain('export const greet');
    expect(part?.contents?.old).toBeDefined();
    // Nothing of the other files is fetched, and a path the version does not have loads nothing.
    expect(await store.load('src/nowhere.ts')).toBe(false);
    expect(fileRequests()).toHaveLength(3);
  });

  it('keeps a cache per version: another version fetches its own file, going back fetches nothing', async () => {
    const { version, store, fileRequests } = setUp();
    await version.open('hello-name', 2);
    await store.load('src/greet.ts');
    await version.open('hello-name', 1);
    expect(store.files().parts('src/greet.ts')).toBeUndefined();
    await store.load('src/greet.ts');
    expect(
      fileRequests().filter((url) => url.includes('/versions/1/')),
    ).toHaveLength(3);
    await version.open('hello-name', 2);
    expect(store.files().parts('src/greet.ts')).toBeDefined();
    expect(await store.load('src/greet.ts')).toBe(true);
    expect(fileRequests()).toHaveLength(6);
  });

  it('loads a context file as its content alone', async () => {
    const { version, store, fileRequests } = setUp();
    await version.open(SHOUT_PLAN.id, 1);
    expect(await store.load('src/greet.ts')).toBe(true);
    expect(fileRequests()).toEqual([
      `/api/bundles/${SHOUT_PLAN.id}/versions/1/files/files/context/src/greet.ts`,
    ]);
    expect(store.files().parts('src/greet.ts')).toEqual({
      contents: { new: expect.stringContaining('argv') as unknown },
    });
  });

  it('marks a failed load and tries again on the next one', async () => {
    const { version, store, refused } = setUp();
    await version.open('hello-name', 2);
    refused.add('/diff/');
    expect(await store.load('src/greet.ts')).toBe(false);
    expect(fileLoad(store.files(), 'src/greet.ts')).toBe('failed');
    refused.clear();
    expect(await store.load('src/greet.ts')).toBe(true);
    expect(fileLoad(store.files(), 'src/greet.ts')).toBe('loaded');
  });
});
