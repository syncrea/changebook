import { TestBed } from '@angular/core/testing';

import { ChangeStore } from './change.store';
import { provideMockApi } from './mock/mock-api';
import { ThreadsStore } from './threads.store';

describe('the threads store, writing', () => {
  const setUp = async () => {
    TestBed.configureTestingModule({
      providers: [
        ThreadsStore,
        ChangeStore,
        ...provideMockApi({ signedIn: true }),
      ],
    });
    const threads = TestBed.inject(ThreadsStore);
    await threads.load('hello-name', 2);
    return { threads, change: TestBed.inject(ChangeStore) };
  };

  it('keeps drafts on the server, so a reload still has them with their places', async () => {
    const { threads } = await setUp();
    await threads.create({
      target: 'walk:intro/1',
      body: 'Why now?',
      draft: true,
      quote: { exact: 'greeted only the world', prefix: '', suffix: '' },
    });
    await threads.create({
      target: 'patch:src/greet.ts#L2',
      body: 'Empty string?',
      draft: true,
    });
    const reloaded = TestBed.runInInjectionContext(() => new ThreadsStore());
    await reloaded.load('hello-name', 2);
    expect(
      reloaded.drafts().map((t) => [t.anchor.target, t.anchor.snapshot !== '']),
    ).toEqual([
      ['walk:intro/1', true],
      ['patch:src/greet.ts#L2', true],
    ]);
  });

  it('refuses a quote that is not in its target and keeps nothing', async () => {
    const { threads } = await setUp();
    const answer = await threads.create({
      target: 'walk:intro/1',
      body: 'x',
      draft: true,
      quote: { exact: 'not there at all', prefix: '', suffix: '' },
    });
    expect(answer.ok).toBe(false);
    expect(threads.drafts()).toEqual([]);
  });

  it('sends the drafts as one review: they turn into open threads and the change asks for changes', async () => {
    const { threads, change } = await setUp();
    await change.open('hello-name');
    for (const body of ['one', 'two', 'three'])
      await threads.create({ target: 'walk:intro/1', body, draft: true });
    const review = await threads.sendReview('request-changes', 'Please look.');
    expect(review.ok ? review.value.threads.length : 0).toBe(3);
    expect(threads.drafts()).toEqual([]);
    expect(threads.open().filter((t) => t.review === 2)).toHaveLength(3);
    await vi.waitFor(() =>
      expect(change.detail()?.status).toBe('changes-requested'),
    );
  });

  it('resolves with closing words, reopens, and deletes only drafts', async () => {
    const { threads } = await setUp();
    const open = threads.open()[0]?.id ?? '';
    await threads.resolve(open, 'Fine as it is.');
    await threads.reopen(open);
    const thread = threads.threads().find((t) => t.id === open);
    expect(thread?.state).toBe('open');
    expect(thread?.replies.map((r) => [r.kind, r.body])).toEqual([
      ['resolved', 'Fine as it is.'],
      ['reopened', ''],
    ]);
    expect((await threads.remove(open)).ok).toBe(false);
  });
});
