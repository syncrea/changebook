import { TestBed } from '@angular/core/testing';
import { apiPaths } from '@changebook/format/contract';

import { ChangeStore } from './change.store';
import { MOCK_SERVER, provideMockApi } from './mock/mock-api';
import { ApiClient } from './request';

describe('the change store', () => {
  const setUp = () => {
    TestBed.configureTestingModule({
      providers: [ChangeStore, ...provideMockApi({ signedIn: true })],
    });
    return {
      store: TestBed.inject(ChangeStore),
      api: TestBed.inject(ApiClient),
    };
  };

  it('deletes only with the id typed back, and then knows the change is gone', async () => {
    const { store, api } = setUp();
    await store.open('hello-name');
    const wrong = await api.act(
      'DELETE',
      apiPaths.bundle('hello-name'),
      undefined,
      { confirm: 'hello' },
    );
    expect(wrong.ok ? undefined : wrong.error.status).toBe(400);
    expect((await store.remove()).ok).toBe(true);
    expect(store.deleted()).toBe(true);
  });

  it('announces a version published while the change is open', async () => {
    const { store } = setUp();
    await store.open('hello-name');
    TestBed.inject(MOCK_SERVER).publishAgain('hello-name');
    await vi.waitFor(() => expect(store.latest()).toBe(3));
    expect(store.announced()).toBe(3);
  });
});
