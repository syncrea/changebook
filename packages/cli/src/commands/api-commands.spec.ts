// The CLI's server scenarios against the real API (add-cli task 3.4): the built backend, not the fake. What only
// the fake can show (the requests on the wire, another API version) stays in server-commands.spec.ts.
import { readFileSync, statSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { join } from 'node:path';

import { apiPaths, createdTokenSchema } from '@changebook/format/contract';

import {
  startApiServer,
  type ApiServer,
} from '../testing/api-server.spec-support.js';
import {
  exampleRepository,
  finishBundle,
  type Repository,
} from '../testing/repo.spec-support.js';

const PASSPHRASE = 'a long test passphrase';
const NAME = `${userInfo().username}@${hostname()}`;
const ID = 'hello-name';

let repo: Repository;
let server: ApiServer;
let env: Record<string, string>;

beforeEach(async () => {
  server = await startApiServer(PASSPHRASE);
  repo = exampleRepository();
  env = { CHANGEBOOK_URL: server.url, CHANGEBOOK_PASSPHRASE: PASSPHRASE };
  expect((await repo.run(['init', ID, '--openspec', 'add-name'])).code).toBe(0);
  finishBundle(repo, ID);
});
afterEach(async () => {
  await server.close();
  repo.done();
});

const run = (
  args: readonly string[],
  extra: Record<string, string | undefined> = {},
  stdin?: string,
) =>
  repo.run(args, {
    env: { ...env, ...extra },
    ...(stdin === undefined ? {} : { stdin }),
  });
const credentialsPath = (): string =>
  join(repo.env['XDG_CONFIG_HOME'] as string, 'changebook/credentials.json');
const publishV1 = async (): Promise<void> => {
  const published = await run(['publish']);
  expect(published.code, published.stderr).toBe(0);
};
/** A token made with the passphrase, as CI would get one. */
const newToken = async (name: string): Promise<string> => {
  const answer = await fetch(server.url + apiPaths.tokens, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase: PASSPHRASE, name }),
  });
  return createdTokenSchema.parse(await answer.json()).token;
};

describe('credentials against the API', () => {
  it('exchange the passphrase once for a stored token named <user>@<host>, 0600, without the passphrase', async () => {
    await publishV1();
    expect((await run(['comments'])).code).toBe(0);
    const file = readFileSync(credentialsPath(), 'utf8');
    expect(JSON.parse(file)).toEqual({
      servers: [
        {
          server: server.url,
          token: expect.stringMatching(/^cbt_/),
          name: NAME,
          id: expect.any(String),
        },
      ],
    });
    expect(statSync(credentialsPath()).mode & 0o777).toBe(0o600);
    expect(file).not.toContain(PASSPHRASE);
    expect((await server.tokens()).map((t) => t.name)).toEqual([NAME]);
  });

  it('get a new token once when the server runs with a new passphrase', async () => {
    await publishV1();
    await server.restart('the new passphrase of the server');
    const listed = await run(['comments'], {
      CHANGEBOOK_PASSPHRASE: 'the new passphrase of the server',
    });
    expect(listed.code, listed.stderr).toBe(0);
    expect(readFileSync(credentialsPath(), 'utf8')).not.toContain(
      'the new passphrase',
    );
  });

  it('say a wrong passphrase was wrong and exit 3', async () => {
    const listed = await run(['comments'], { CHANGEBOOK_PASSPHRASE: 'wrong' });
    expect(listed.code).toBe(3);
    expect(listed.stderr).toMatch(/passphrase was wrong/);
  });

  it('come from login, and logout revokes the token on the server', async () => {
    const login = await run(
      ['login', '--name', 'ci@box'],
      { CHANGEBOOK_PASSPHRASE: undefined },
      `${PASSPHRASE}\n`,
    );
    expect(login.code, login.stderr).toBe(0);
    expect((await server.tokens()).map((t) => t.name)).toEqual(['ci@box']);
    const logout = await run(['logout'], { CHANGEBOOK_PASSPHRASE: undefined });
    expect(logout.code, logout.stderr).toBe(0);
    expect(await server.tokens()).toEqual([]);
    expect(JSON.parse(readFileSync(credentialsPath(), 'utf8'))).toEqual({
      servers: [],
    });
  });

  it('take CHANGEBOOK_TOKEN, and logout revokes that token', async () => {
    const token = await newToken('ci');
    const given = { CHANGEBOOK_TOKEN: token, CHANGEBOOK_PASSPHRASE: undefined };
    const published = await run(['publish'], given);
    expect(published.code, published.stderr).toBe(0);
    expect((await server.bundle(ID)).versions[0]?.publisher).toBe('ci');
    const logout = await run(['logout'], given);
    expect(logout.code, logout.stderr).toBe(0);
    expect(await server.tokens()).toEqual([]);
    expect((await run(['comments'], given)).code).toBe(3);
  });
});

describe('publishing to the API', () => {
  it('sends version 1 and prints its URL; version 2 needs a note', async () => {
    const first = await run(['publish']);
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout).toBe(
      `published ${ID} v1: ${server.url}/c/${ID}/v/1\n`,
    );
    expect((await run(['publish'])).code).toBe(2);
    const second = await run(['publish', '--note', 'Again.']);
    expect(second.code, second.stderr).toBe(0);
    expect((await server.bundle(ID)).latestVersion).toBe(2);
  });

  it('takes a planned hand-over (a pull, then the next version), and refuses the folder left behind (add-plan-phase D9)', async () => {
    await publishV1();
    const other = exampleRepository();
    onTestFinished(() => other.done());
    const pulled = await other.run(['pull', ID], { env });
    expect(pulled.code, pulled.stderr).toBe(0);
    const handedOver = await other.run(
      ['publish', '--note', 'From elsewhere.'],
      { env },
    );
    expect(handedOver.code, handedOver.stderr).toBe(0);
    expect(handedOver.stdout).toBe(
      `published ${ID} v2: ${server.url}/c/${ID}/v/2\n`,
    );
    // This checkout still has version 1 recorded: publishing would drop version 2's work.
    const mine = await run(['publish', '--note', 'Mine.']);
    expect(mine.code).toBe(1);
    expect(mine.stderr).toContain(
      `v2 of ${ID} was published by ${NAME} after this folder's v1: \`changebook pull ${ID}\``,
    );
    expect((await server.bundle(ID)).latestVersion).toBe(2);
  });
});

describe('feedback from the API', () => {
  it('reads a review round, answers a thread with the next version, and sets the status', async () => {
    await publishV1();
    const waiting = run(['comments', '--wait', '10']);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const thread = await server.comment(ID, {
      version: 1,
      target: 'walk:first-the-greeting-takes-a-name/1',
      body: 'Should an empty name fall back too?',
    });
    await server.comment(ID, {
      version: 1,
      target: 'patch:src/greet.ts#L4-L7',
      body: 'Fine.',
    });
    await server.review(ID, { verdict: 'request-changes', body: 'Nearly.' });
    const waited = await waiting;
    expect(waited.code, waited.stderr).toBe(0);
    expect(waited.stdout).toMatch(
      /^review 1 on v1: request-changes by Owner \(2 threads\)\nNearly\./,
    );
    expect(waited.stdout).toContain(
      'walkthrough step "First the greeting takes a name", paragraph 1',
    );
    expect(waited.stdout).toMatch(/src\/greet\.ts:4-7/);
    expect((await run(['comments', '--wait', '1'])).stdout).toBe(
      'no feedback yet\n',
    );

    expect(
      (await run(['address', thread.id, 'Done: it falls back too.'])).code,
    ).toBe(0);
    const second = await run(['publish', '--note', 'Empty names too.']);
    expect(second.code, second.stderr).toBe(0);
    expect(
      (await server.threads(ID)).find((t) => t.id === thread.id),
    ).toMatchObject({ state: 'resolved', resolvedIn: 2 });

    const other = (await server.threads(ID)).find((t) => t.id !== thread.id);
    const resolved = await run([
      'resolve',
      other?.id ?? '',
      '--reply',
      'Thanks.',
    ]);
    expect(resolved.code, resolved.stderr).toBe(0);
    const reopened = await run(['reopen', other?.id ?? '']);
    expect(reopened.code, reopened.stderr).toBe(0);
    expect(
      (await server.threads(ID)).find((t) => t.id === other?.id)?.state,
    ).toBe('open');

    expect((await run(['status', 'merged'])).code).toBe(0);
    expect((await server.bundle(ID)).status).toBe('merged');
  });

  it('pulls a version back into the folder', async () => {
    await publishV1();
    repo.write(`.changebook/${ID}/walkthrough.md`, '# Changed\n');
    expect((await run(['pull'])).code).toBe(1);
    const forced = await run(['pull', '--force']);
    expect(forced.code, forced.stderr).toBe(0);
    expect(repo.read(`.changebook/${ID}/walkthrough.md`)).toContain(
      '# Greet someone by name',
    );
  });
});
