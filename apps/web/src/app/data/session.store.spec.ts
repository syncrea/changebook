import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MOCK_SERVER, provideMockApi } from './mock/mock-api';
import {
  safeNext,
  SessionStore,
  waitText,
  withoutLoginCode,
} from './session.store';

describe('the session', () => {
  const store = (): InstanceType<typeof SessionStore> => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), ...provideMockApi()],
    });
    return TestBed.inject(SessionStore);
  };

  it('says a wrong passphrase, then after too many attempts how long to wait', async () => {
    const session = store();
    const first = await session.login('nope');
    expect(first.ok ? undefined : first.error).toEqual({ kind: 'wrong' });
    for (let i = 0; i < 4; i++) await session.login('nope');
    const blocked = await session.login('changebook');
    expect(blocked.ok ? undefined : blocked.error).toEqual({
      kind: 'rate-limited',
      retryAfterSeconds: 600,
    });
    expect(waitText(600)).toBe('10 minutes');
  });

  it('logs in with the passphrase and knows the name', async () => {
    const session = store();
    expect(await session.ensure()).toBe(false);
    expect((await session.login('changebook')).ok).toBe(true);
    expect(session.state()).toBe('signed-in');
    expect(session.name()).toBe('Owner');
  });

  it('logs in once with a one-time code: the same code again is refused', async () => {
    const session = store();
    TestBed.inject(MOCK_SERVER).loginCodes.add('cbl_once');
    expect((await session.login({ code: 'cbl_once' })).ok).toBe(true);
    const again = await session.login({ code: 'cbl_once' });
    expect(again.ok ? undefined : again.error).toEqual({ kind: 'wrong' });
  });

  it('drops only the login code from an address, keeping the page asked for and the hash', () => {
    expect(
      withoutLoginCode(
        'http://127.0.0.1:4380/login?code=cbl_x&next=%2Fc%2Fa#k',
      ),
    ).toBe('http://127.0.0.1:4380/login?next=%2Fc%2Fa#k');
  });

  it.each([
    ['/c/hello-name/v/1?tab=changes', '/c/hello-name/v/1?tab=changes'],
    ['//evil.example/x', '/'],
    ['/\\evil.example', '/'],
    ['https://evil.example', '/'],
    ['javascript:alert(1)', '/'],
    [undefined, '/'],
  ])(
    'goes after login to %s only when it is a path of this app',
    (next, to) => {
      expect(safeNext(next)).toBe(to);
    },
  );

  it.each([
    [1, '1 second'],
    [45, '45 seconds'],
    [61, '2 minutes'],
  ])('words a wait of %s seconds', (seconds, text) => {
    expect(waitText(seconds)).toBe(text);
  });
});
