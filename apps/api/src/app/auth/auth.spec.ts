import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import {
  apiPaths,
  loginCodeSchema,
  sessionAnswerSchema,
  tokenListSchema,
} from '@changebook/format/contract';

import { AuthService } from './auth.service.js';
import {
  exampleVersion,
  TEST_AGENT,
  TEST_ORIGIN,
  TEST_PASSPHRASE,
  testApp,
  type TestApp,
} from '../../test-app.spec-support.js';

const DAY = 24 * 60 * 60 * 1000;
const backend = testApp();

const secretsOf = (app: TestApp) => ({
  cookie: app.credentials.owner['cookie'] ?? '',
  token: (app.credentials.agent['authorization'] ?? '').replace('Bearer ', ''),
});

describe('auth', () => {
  it('logs the web in with an HttpOnly, SameSite=Strict cookie and knows who calls', async () => {
    const app = await backend.start();
    expect(secretsOf(app).cookie).toMatch(/^changebook_session=cbs_/);
    const owner = await app.request('GET', apiPaths.session, { as: 'owner' });
    expect(sessionAnswerSchema.parse(owner.body)).toEqual({
      kind: 'session',
      name: 'Owner',
    });
    const agent = await app.request('GET', apiPaths.session);
    expect(agent.body).toEqual({ kind: 'token', name: TEST_AGENT });
    const login = await app.request('POST', apiPaths.session, {
      as: 'none',
      body: { passphrase: TEST_PASSPHRASE },
    });
    expect(login.status).toBe(204);
    expect(login.headers['set-cookie']).toMatch(
      /^changebook_session=cbs_[\w-]+; Path=\/; HttpOnly; SameSite=Strict$/,
    );
  });

  it('answers 401 wrong-passphrase to a wrong passphrase, for a session and for a token', async () => {
    const app = await backend.start();
    for (const [url, body] of [
      [apiPaths.session, { passphrase: 'not the passphrase' }],
      [apiPaths.tokens, { passphrase: 'not the passphrase', name: 'x' }],
    ] as const) {
      const answer = await app.request('POST', url, { as: 'none', body });
      expect(answer.status).toBe(401);
      expect(answer.body.code).toBe('wrong-passphrase');
      expect(answer.raw.toString()).not.toContain('not the passphrase');
    }
  });

  it.each([
    ['GET', apiPaths.session],
    ['GET', apiPaths.tokens],
    ['GET', apiPaths.events],
    ['GET', apiPaths.bundles],
    ['GET', apiPaths.comments('hello-name')],
    ['POST', apiPaths.reviews('hello-name')],
  ] as const)(
    'refuses %s %s without a credential, and with a made-up one',
    async (method, url) => {
      const app = await backend.start();
      for (const headers of [
        {} as Record<string, string>,
        { authorization: 'Bearer cbt_made-up' },
        { authorization: 'Basic eDp5' },
        { cookie: 'changebook_session=cbs_made-up' },
      ]) {
        const answer = await app.request(method, url, { as: 'none', headers });
        expect(answer.status).toBe(401);
        expect(answer.body.code).toBe('unauthenticated');
      }
    },
  );

  it('answers health and meta without a credential', async () => {
    const app = await backend.start();
    expect(
      (await app.request('GET', apiPaths.health, { as: 'none' })).status,
    ).toBe(200);
    expect(
      (await app.request('GET', apiPaths.meta, { as: 'none' })).status,
    ).toBe(200);
  });

  it('ends a session 30 days after its last use, not after its first', async () => {
    const clock = { now: Date.parse('2026-12-14T10:00:00Z') };
    const app = await backend.start({ auth: { now: () => clock.now } });
    const status = async (as: 'owner' | 'agent') =>
      (await app.request('GET', apiPaths.session, { as })).status;
    clock.now += 29 * DAY;
    expect(await status('owner')).toBe(200);
    clock.now += 29 * DAY;
    expect(await status('owner')).toBe(200);
    clock.now += 31 * DAY;
    const late = await app.request('GET', apiPaths.session, { as: 'owner' });
    expect(late.status).toBe(401);
    expect(late.body.code).toBe('unauthenticated');
    expect(await status('agent')).toBe(200);
  });

  it('finishes writing a last use before it closes', async () => {
    const clock = { now: Date.parse('2026-12-14T10:00:00Z') };
    const app = await backend.start({ auth: { now: () => clock.now } });
    clock.now += 2 * DAY;
    expect(
      (await app.request('GET', apiPaths.session, { as: 'agent' })).status,
    ).toBe(200);
    await app.app.close();
    expect(
      (await readdir(app.dataDir)).filter((f) => f.endsWith('.tmp')),
    ).toEqual([]);
    const file = JSON.parse(
      await readFile(join(app.dataDir, 'auth.json'), 'utf8'),
    ) as { credentials: { lastUsedAt: string }[] };
    expect(file.credentials.map((c) => c.lastUsedAt)).toContain(
      new Date(clock.now).toISOString(),
    );
  });

  it('lists tokens without their value and refuses a revoked one', async () => {
    const app = await backend.start();
    const list = tokenListSchema.parse(
      (await app.request('GET', apiPaths.tokens, { as: 'owner' })).body,
    );
    expect(list.tokens.map((t) => t.name)).toEqual([TEST_AGENT]);
    expect(JSON.stringify(list)).not.toContain(secretsOf(app).token);
    const id = list.tokens[0]?.id ?? '';
    const revoke = () =>
      app.request('DELETE', apiPaths.token(id), { as: 'owner' });
    expect((await revoke()).status).toBe(204);
    const after = await app.request('GET', apiPaths.session);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('unauthenticated');
    expect((await revoke()).status).toBe(404);
  });

  it('logs out: a session clears its cookie, a token revokes itself', async () => {
    const app = await backend.start();
    const out = await app.request('DELETE', apiPaths.session, { as: 'owner' });
    expect(out.status).toBe(204);
    expect(out.headers['set-cookie']).toContain('Max-Age=0');
    expect(
      (await app.request('GET', apiPaths.session, { as: 'owner' })).status,
    ).toBe(401);
    expect((await app.request('DELETE', apiPaths.session)).status).toBe(204);
    expect((await app.request('GET', apiPaths.session)).status).toBe(401);
  });

  it('keeps only hashes in auth.json, readable by the owner alone', async () => {
    const app = await backend.start();
    const path = join(app.dataDir, 'auth.json');
    const text = await readFile(path, 'utf8');
    const { cookie, token } = secretsOf(app);
    const session = cookie.split('=')[1] ?? '';
    expect(session).not.toBe('');
    for (const secret of [
      session,
      token,
      TEST_PASSPHRASE,
      session.slice(4),
      token.slice(4),
    ])
      expect(text).not.toContain(secret);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });

  it('refuses a cookie POST without X-Changebook or with another origin (403 csrf), and changes nothing', async () => {
    const app = await backend.start();
    await app.publish(exampleVersion(1));
    const url = apiPaths.comments('hello-name');
    const body = {
      version: 1,
      target: 'bundle',
      body: 'A cross-site comment',
      draft: false,
    };
    const { cookie } = secretsOf(app);
    for (const headers of [
      { cookie, origin: TEST_ORIGIN } as Record<string, string>,
      { cookie, 'x-changebook': '1', origin: 'https://evil.example' },
    ]) {
      const answer = await app.request('POST', url, {
        as: 'none',
        headers,
        body,
      });
      expect(answer.status).toBe(403);
      expect(answer.body.code).toBe('csrf');
    }
    expect((await app.request('GET', url)).body).toEqual({ threads: [] });
    expect((await app.request('POST', url, { body })).status).toBe(201);
  });

  it('answers 429 with Retry-After after 5 wrong passphrases from one address, even to the right one', async () => {
    const app = await backend.start();
    const guesses = Array.from({ length: 5 }, () =>
      app.request('POST', apiPaths.session, {
        as: 'none',
        body: { passphrase: 'a wrong guess here' },
      }),
    );
    expect((await Promise.all(guesses)).map((a) => a.status)).toEqual([
      401, 401, 401, 401, 401,
    ]);
    const right = await app.request('POST', apiPaths.tokens, {
      as: 'none',
      body: { passphrase: TEST_PASSPHRASE, name: 'x' },
    });
    expect(right.status).toBe(429);
    expect(right.body.code).toBe('rate-limited');
    expect(Number(right.headers['retry-after'])).toBeGreaterThan(0);
    const elsewhere = await app.app.inject({
      method: 'POST',
      url: apiPaths.session,
      remoteAddress: '192.168.1.77',
      payload: { passphrase: TEST_PASSPHRASE },
    });
    expect(elsewhere.statusCode).toBe(204);
  });
});

describe('auth across restarts and behind the proxy', () => {
  it('ends every session and token when the server restarts with another passphrase', async () => {
    const first = await backend.start();
    const old = first.credentials;
    const statuses = async (app: TestApp) => [
      (
        await app.request('GET', apiPaths.session, {
          as: 'none',
          headers: old.owner,
        })
      ).status,
      (
        await app.request('GET', apiPaths.session, {
          as: 'none',
          headers: old.agent,
        })
      ).status,
    ];
    const same = await first.restart();
    expect(await statuses(same)).toEqual([200, 200]);
    await same.app.close();
    const changed = await backend.start({
      dataDir: first.dataDir,
      config: { passphrase: 'another long passphrase' },
    });
    expect(await statuses(changed)).toEqual([401, 401]);
  });

  it('sets the __Host- cookie with Secure when the trusted proxy forwards HTTPS', async () => {
    const app = await backend.start({ config: { trustProxy: true } });
    const https = {
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '192.168.1.20',
    };
    const login = await app.request('POST', apiPaths.session, {
      as: 'none',
      headers: https,
      body: { passphrase: TEST_PASSPHRASE },
    });
    expect(login.status).toBe(204);
    const cookie = String(login.headers['set-cookie']);
    expect(cookie).toMatch(
      /^__Host-changebook_session=cbs_[\w-]+; Path=\/; HttpOnly; SameSite=Strict; Secure$/,
    );
    const who = await app.request('GET', apiPaths.session, {
      as: 'none',
      headers: { ...https, cookie: cookie.split(';')[0] ?? '' },
    });
    expect(who.status).toBe(200);
  });
});

describe('one-time login codes', () => {
  const askCode = async (app: TestApp): Promise<string> => {
    const answer = await app.request('POST', apiPaths.loginCodes);
    expect(answer.status).toBe(201);
    return loginCodeSchema.parse(answer.body).code;
  };
  const exchange = (app: TestApp, code: string) =>
    app.request('POST', apiPaths.session, { as: 'none', body: { code } });

  it('logs a browser in once: the code gives a session, the same code again a 401 like a wrong passphrase', async () => {
    const app = await backend.start();
    const code = await askCode(app);
    const first = await exchange(app, code);
    expect(first.status).toBe(204);
    const cookie = String(first.headers['set-cookie']).split(';')[0] ?? '';
    const who = await app.request('GET', apiPaths.session, {
      as: 'none',
      headers: { cookie },
    });
    expect(who.body).toEqual({ kind: 'session', name: 'Owner' });
    const second = await exchange(app, code);
    expect(second.status).toBe(401);
    expect(second.body.code).toBe('wrong-passphrase');
    expect(second.raw.toString()).not.toContain(code);
  });

  it('refuses a code 61 seconds after it was issued, and one that was never issued', async () => {
    const clock = { now: Date.parse('2026-12-14T10:00:00Z') };
    const app = await backend.start({ auth: { now: () => clock.now } });
    const code = await askCode(app);
    clock.now += 61_000;
    expect((await exchange(app, code)).status).toBe(401);
    expect((await exchange(app, 'cbl_made-up')).status).toBe(401);
  });

  it('lets a code of 10 minutes (the start-up link of changebook serve) log in once within them, not after', async () => {
    const clock = { now: Date.parse('2026-12-14T10:00:00Z') };
    const app = await backend.start({ auth: { now: () => clock.now } });
    const auth = app.app.get(AuthService);
    const kept = auth.issueLoginCode(10 * 60_000);
    expect(Date.parse(kept.expiresAt) - clock.now).toBe(10 * 60_000);
    const late = auth.issueLoginCode(10 * 60_000);
    clock.now += 9 * 60_000;
    expect((await exchange(app, kept.code)).status).toBe(204);
    expect((await exchange(app, kept.code)).status).toBe(401);
    clock.now += 60_000;
    expect((await exchange(app, late.code)).status).toBe(401);
    // The codes of `POST /api/login-codes` keep their minute.
    const code = await askCode(app);
    clock.now += 61_000;
    expect((await exchange(app, code)).status).toBe(401);
  });

  it('gives a code only to a token: a session cookie or nothing gets 401', async () => {
    const app = await backend.start();
    for (const as of ['owner', 'none'] as const) {
      const answer = await app.request('POST', apiPaths.loginCodes, { as });
      expect(answer.status).toBe(401);
      expect(answer.body.code).toBe('unauthenticated');
    }
  });

  it('counts wrong codes in the login rate limit', async () => {
    const app = await backend.start();
    for (let i = 0; i < 5; i += 1)
      expect((await exchange(app, `cbl_guess-${i}`)).status).toBe(401);
    const code = await askCode(app);
    const blocked = await exchange(app, code);
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('rate-limited');
  });
});
