import { TestBed } from '@angular/core/testing';
import {
  apiPaths,
  bundleListSchema,
  sessionAnswerSchema,
} from '@changebook/format/contract';
import { z } from 'zod';

import { provideMockApi } from './mock/mock-api';
import { ApiClient, failureOf, retryAfterOf, urlOf } from './request';
import { API_FETCH } from './transport';

describe('request helpers', () => {
  it('builds a query string without empty values', () => {
    expect(
      urlOf('/api/bundles', {
        status: 'open',
        repo: '',
        q: undefined,
        version: 2,
      }),
    ).toBe('/api/bundles?status=open&version=2');
    expect(urlOf('/api/bundles')).toBe('/api/bundles');
  });

  it.each([
    ['600', 600],
    [' 30 ', 30],
    ['Wed, 14 Dec 2026 10:10:00 GMT', 600],
    ['soon', undefined],
    [null, undefined],
  ])('reads Retry-After %s as %s seconds', (header, seconds) => {
    expect(retryAfterOf(header, Date.parse('2026-12-14T10:00:00Z'))).toBe(
      seconds,
    );
  });

  it('keeps the API error shape and tells 401 from other refusals', () => {
    expect(
      failureOf(401, { code: 'wrong-passphrase', message: 'No.' }),
    ).toMatchObject({
      kind: 'unauthorized',
      code: 'wrong-passphrase',
    });
    expect(
      failureOf(429, { code: 'rate-limited', message: 'Wait.' }, 600),
    ).toMatchObject({
      kind: 'refused',
      retryAfterSeconds: 600,
    });
    expect(failureOf(502, '<html>bad gateway</html>')).toMatchObject({
      kind: 'refused',
      code: 'http-502',
    });
  });
});

describe('ApiClient against the mock API', () => {
  const setUp = (signedIn: boolean): { api: ApiClient } => {
    TestBed.configureTestingModule({ providers: provideMockApi({ signedIn }) });
    return { api: TestBed.inject(ApiClient) };
  };

  it('sends the CSRF header with every change (the server refuses one without)', async () => {
    const { api } = setUp(true);
    const raw = TestBed.inject(API_FETCH);
    const bare = await raw('/api/bundles/hello-name?confirm=hello-name', {
      method: 'DELETE',
    });
    expect(bare.status).toBe(403);
    const answer = await api.act(
      'DELETE',
      apiPaths.bundle('hello-name'),
      undefined,
      { confirm: 'hello-name' },
    );
    expect(answer.ok).toBe(true);
  });

  it('announces a 401 outside the session route, and not on a failed login', async () => {
    const { api } = setUp(false);
    let announced = 0;
    api.unauthorized.subscribe(() => announced++);
    await api.act('POST', apiPaths.session, { passphrase: 'wrong' });
    expect(announced).toBe(0);
    const answer = await api.get(apiPaths.bundles, bundleListSchema);
    expect(answer.ok ? undefined : answer.error.kind).toBe('unauthorized');
    expect(announced).toBe(1);
  });

  it('refuses an answer that does not fit the contract', async () => {
    const { api } = setUp(true);
    const answer = await api.get(
      apiPaths.session,
      sessionAnswerSchema.extend({ extra: z.string() }),
    );
    expect(answer.ok ? undefined : answer.error.kind).toBe('invalid');
  });

  it('says when the server cannot be reached', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: API_FETCH,
          useValue: () => Promise.reject(new TypeError('offline')),
        },
      ],
    });
    const answer = await TestBed.inject(ApiClient).get(
      apiPaths.session,
      sessionAnswerSchema,
    );
    expect(answer.ok ? undefined : answer.error.kind).toBe('unreachable');
  });
});
