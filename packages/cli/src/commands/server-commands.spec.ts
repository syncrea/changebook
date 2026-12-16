import { readFileSync, rmSync, statSync } from 'node:fs';
import { hostname, userInfo } from 'node:os';
import { join } from 'node:path';

import { INDEX_VERSION } from '@changebook/format';

import pkg from '../../package.json' with { type: 'json' };
import {
  startFakeServer,
  type FakeServer,
} from '../testing/fake-server.spec-support.js';
import {
  exampleRepository,
  exampleWalkthrough,
  finishBundle,
  type Repository,
} from '../testing/repo.spec-support.js';

const PASSPHRASE = 'a long test passphrase';
const NAME = `${userInfo().username}@${hostname()}`;

let repo: Repository;
let server: FakeServer;
let env: Record<string, string>;

beforeEach(async () => {
  server = await startFakeServer(PASSPHRASE);
  repo = exampleRepository();
  env = { CHANGEBOOK_URL: server.url, CHANGEBOOK_PASSPHRASE: PASSPHRASE };
  expect(
    (await repo.run(['init', 'hello-name', '--openspec', 'add-name'])).code,
  ).toBe(0);
  finishBundle(repo, 'hello-name');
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

describe('credentials', () => {
  it('exchange the passphrase from the environment once for a stored token, 0600, without the passphrase', async () => {
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'patch:src/greet.ts#L1-L2',
      body: 'Why optional?',
    });
    const listed = await run(['comments']);
    expect(listed.code, listed.stderr).toBe(0);
    expect(listed.stdout).toContain('Why optional?');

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
    expect(
      server.requests.filter((r) => r.path === '/api/tokens'),
    ).toHaveLength(1);
    const token = (JSON.parse(file) as { servers: { token: string }[] })
      .servers[0]?.token as string;
    expect(listed.stdout + listed.stderr).not.toContain(token);
    expect(
      server.requests.every(
        (r) =>
          r.path === '/api/tokens' ||
          r.headers['x-changebook-cli'] === pkg.version,
      ),
    ).toBe(true);
  });

  it('get a new token once when the stored one is refused (the passphrase changed)', async () => {
    await publishV1();
    server.revokeTokens();
    server.passphrase = 'the new passphrase';
    const listed = await run(['comments'], {
      CHANGEBOOK_PASSPHRASE: 'the new passphrase',
    });
    expect(listed.code, listed.stderr).toBe(0);
    expect(
      server.requests.filter((r) => r.path === '/api/tokens'),
    ).toHaveLength(2);
    expect(readFileSync(credentialsPath(), 'utf8')).not.toContain(
      'the new passphrase',
    );
  });

  it('say a wrong passphrase was wrong and exit 3', async () => {
    const listed = await run(['comments'], { CHANGEBOOK_PASSPHRASE: 'wrong' });
    expect(listed.code).toBe(3);
    expect(listed.stderr).toMatch(/passphrase was wrong/);
    expect(listed.stderr).not.toContain('wrong\n');
  });

  it('come from login with hidden input, and logout revokes the token', async () => {
    const login = await run(
      ['login', '--name', 'ci@box'],
      { CHANGEBOOK_PASSPHRASE: undefined },
      `${PASSPHRASE}\n`,
    );
    expect(login.code, login.stderr).toBe(0);
    expect(login.stdout + login.stderr).not.toContain(PASSPHRASE);
    expect(server.tokenCount()).toBe(1);
    expect(
      (
        await run(['open', '--print', '--bundle', 'hello-name'], {
          CHANGEBOOK_PASSPHRASE: undefined,
        })
      ).stdout,
    ).toBe(`${server.url}/c/hello-name\n`);
    const logout = await run(['logout'], { CHANGEBOOK_PASSPHRASE: undefined });
    expect(logout.code, logout.stderr).toBe(0);
    expect(server.tokenCount()).toBe(0);
    expect(JSON.parse(readFileSync(credentialsPath(), 'utf8'))).toEqual({
      servers: [],
    });
  });

  it('take CHANGEBOOK_TOKEN over everything, and a server of another API version is refused before anything else is sent', async () => {
    server.addToken('cbt_given', 'ci');
    server.apiVersion = 2;
    const refused = await run(['publish'], {
      CHANGEBOOK_TOKEN: 'cbt_given',
      CHANGEBOOK_PASSPHRASE: undefined,
    });
    expect(refused.code).toBe(1);
    expect(refused.stderr).toMatch(/update the plugin: changebook self-update/);
    expect(server.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/meta',
    ]);
  });

  it('refuse a server of an older bundle format, naming the server as the one to update', async () => {
    server.formats = [1];
    const refused = await run(['comments']);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(
      'the server reads bundle formats 1, this CLI writes 2: update the server',
    );
    expect(server.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /api/meta',
    ]);
  });
});

describe('publish', () => {
  it('sends version 1 and prints its URL and each warning once; version 2 needs a note and uploads nothing without one', async () => {
    repo.write(
      '.changebook/hello-name/walkthrough.md',
      `${exampleWalkthrough()}\n<b>raw</b>\n`,
    );
    const first = await run(['publish']);
    expect(first.code, first.stderr).toBe(0);
    expect(first.stdout).toBe(
      `published hello-name v1: ${server.url}/c/hello-name/v/1\n`,
    );
    // Each warning once: the server's, not the local check's again.
    expect(first.stderr.match(/raw-html/g)).toHaveLength(1);
    expect(server.bundles.get('hello-name')?.versions).toHaveLength(1);
    expect(
      JSON.parse(repo.read('.changebook/hello-name/.state.json')),
    ).toMatchObject({ server: server.url, version: 1 });

    const second = await run(['publish']);
    expect(second.code).toBe(2);
    expect(second.stderr).toMatch(/--note/);
    expect(
      server.requests.filter(
        (r) => r.method === 'POST' && r.path.endsWith('/versions'),
      ),
    ).toHaveLength(1);
  });

  it('says who is ahead on a version conflict and exits 1', async () => {
    server.conflictOnce = true;
    await run(['publish']).then((r) => expect(r.code).toBe(1));
    await publishV1();
    server.conflictOnce = true;
    const conflict = await run(['publish', '--note', 'More.']);
    expect(conflict.code).toBe(1);
    expect(conflict.stderr).toMatch(
      /version 1 of hello-name was published by .*`changebook pull`/,
    );
  });
});

describe('one holder at a time (add-plan-phase D9)', () => {
  it('refuses a folder that never published or pulled an id the server has, and uploads nothing', async () => {
    await publishV1();
    rmSync(join(repo.dir, '.changebook/hello-name/.state.json'));
    const refused = await run(['publish', '--note', 'Fresh start.']);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toContain(
      `v1 of hello-name was published by ${NAME}, and this folder never published or pulled hello-name: \`changebook pull hello-name\``,
    );
    expect(server.bundles.get('hello-name')?.versions).toHaveLength(1);
  });

  it('refuses a folder behind the server (A folder behind the server)', async () => {
    await publishV1();
    const other = exampleRepository();
    onTestFinished(() => other.done());
    expect((await other.run(['pull', 'hello-name'], { env })).code).toBe(0);
    const ahead = await other.run(['publish', '--note', 'Theirs.'], { env });
    expect(ahead.code, ahead.stderr).toBe(0);
    const behind = await run(['publish', '--note', 'Mine.']);
    expect(behind.code).toBe(1);
    expect(behind.stderr).toContain(
      `v2 of hello-name was published by ${NAME} after this folder's v1: \`changebook pull hello-name\``,
    );
    expect(server.bundles.get('hello-name')?.versions).toHaveLength(2);
  });

  it('hints at `phase build` once a plan is approved, and still publishes', async () => {
    expect((await run(['phase', 'plan'])).code).toBe(0);
    await publishV1();
    server.review('hello-name', { verdict: 'approve' });
    const next = await run(['publish', '--note', 'Built as planned.']);
    expect(next.code, next.stderr).toBe(0);
    expect(next.stderr).toContain(
      'hint: the plan was approved in v1: `changebook phase build` before publishing the build',
    );
    expect((await run(['phase', 'build'])).code).toBe(0);
    server.review('hello-name', { verdict: 'approve' });
    const build = await run(['publish', '--note', 'Again.']);
    expect(build.code, build.stderr).toBe(0);
    expect(build.stderr).not.toContain('hint:');
  });
});

describe('feedback', () => {
  it('shows a comment on diff lines with its place, text and author', async () => {
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'patch:src/greet.ts#L1-L2',
      body: 'Why optional?',
    });
    const listed = await run(['comments']);
    expect(listed.stdout).toMatch(/^c_\w+ {2}open {2}src\/greet\.ts:1-2\n/);
    expect(listed.stdout).toMatch(/ {2}Owner:\n {4}Why optional\?/);
    const json = JSON.parse((await run(['comments', '--json'])).stdout) as {
      threads: unknown[];
    };
    expect(json.threads).toHaveLength(1);
  });

  it('shows an approve with an overall comment and no thread, also after --wait saw it', async () => {
    await publishV1();
    server.review('hello-name', {
      verdict: 'approve',
      body: 'Terms are fine.\nShow the logo.',
    });
    expect((await run(['comments', '--wait', '1'])).stdout).toContain(
      'Show the logo.',
    );
    const listed = await run(['comments']);
    expect(listed.code, listed.stderr).toBe(0);
    expect(listed.stdout).toBe(
      'review 1 on v1: approve by Owner (0 threads)\nTerms are fine.\nShow the logo.\n\nno open threads\n',
    );
    const json = JSON.parse((await run(['comments', '--json'])).stdout) as {
      reviews: { verdict: string; body: string }[];
      threads: unknown[];
    };
    expect(json.reviews).toMatchObject([
      { verdict: 'approve', body: 'Terms are fine.\nShow the logo.' },
    ]);
    expect(json.threads).toEqual([]);
  });

  it('--wait after plain comments waits for the next review instead of printing the one already read', async () => {
    await publishV1();
    server.review('hello-name', {
      verdict: 'request-changes',
      body: 'Nearly.',
    });
    expect((await run(['comments'])).stdout).toContain('Nearly.');
    expect(
      JSON.parse(repo.read('.changebook/hello-name/.state.json')),
    ).toMatchObject({ seenRound: 1 });
    expect((await run(['comments', '--wait', '1'])).stdout).toBe(
      'no feedback yet\n',
    );
    server.review('hello-name', { verdict: 'approve', body: 'Good now.' });
    const waited = await run(['comments', '--wait', '1']);
    expect(waited.stdout).toMatch(/^review 2 on v1: approve by Owner/);
    expect(waited.stdout).not.toContain('Nearly.');
  });

  it('--json counts as read too, and an older review shown again never lowers the mark', async () => {
    await publishV1();
    server.review('hello-name', { verdict: 'comment', body: 'First.' });
    server.review('hello-name', { verdict: 'comment', body: 'Second.' });
    await run(['comments', '--json']);
    const state = (): unknown =>
      JSON.parse(repo.read('.changebook/hello-name/.state.json'));
    expect(state()).toMatchObject({ seenRound: 2 });
    repo.write(
      '.changebook/hello-name/.state.json',
      JSON.stringify({ ...(state() as object), seenRound: 5 }),
    );
    await run(['comments']);
    expect(state()).toMatchObject({ seenRound: 5 });
  });

  it('--wait rides out a server that is briefly unavailable and prints the review that comes after', async () => {
    await publishV1();
    server.reviewOutages = 2;
    setTimeout(
      () => server.review('hello-name', { verdict: 'approve', body: 'Fine.' }),
      4000,
    );
    const waited = await run(['comments', '--wait', '30']);
    expect(waited.code, waited.stderr).toBe(0);
    expect(waited.stdout).toContain('Fine.');
    expect(waited.stderr).toMatch(/http-503.*trying again in 1 s/);
    expect(waited.stderr).toMatch(/trying again in 2 s/);
  }, 20_000);

  it('shows the review with its body above the open threads it sent', async () => {
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'bundle',
      body: 'Which token?',
    });
    server.review('hello-name', { verdict: 'approve', body: 'Token only.' });
    const listed = await run(['comments']);
    expect(listed.stdout).toMatch(
      /^review 1 on v1: approve by Owner \(1 threads\)\nToken only\.\n\nc_\w+ {2}open/,
    );
    expect(listed.stdout).toContain('Which token?');
  });

  it('names walkthrough places by their step from the index', async () => {
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'walk:then-the-command-line-passes-it-on/2',
      body: 'Clear.',
    });
    const listed = await run(['comments']);
    expect(listed.stdout).toContain(
      'walkthrough step "Then the command line passes it on", paragraph 2',
    );
  });

  it('names the side to update when the server serves indexes of another version (lean-version-index)', async () => {
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'walk:then-the-command-line-passes-it-on/2',
      body: 'Clear.',
    });
    server.indexVersion = INDEX_VERSION + 1;
    const newer = await run(['comments']);
    expect(newer.code).toBe(1);
    expect(newer.stderr).toContain(
      `the server serves indexes of version ${INDEX_VERSION + 1}, this CLI reads ${INDEX_VERSION}: update the plugin: changebook self-update`,
    );
    expect(newer.stderr).not.toMatch(/unexpected body/);
    server.indexVersion = undefined;
    const older = await run(['comments']);
    expect(older.code).toBe(1);
    expect(older.stderr).toContain(
      `the server serves indexes older than version ${INDEX_VERSION}, this CLI reads ${INDEX_VERSION}: update the server`,
    );
    expect(
      server.requests.filter((r) => /\/versions\/\d+$/.test(r.path)),
    ).toEqual([]);
  });

  it('shows a decision on an open question with its question, options and pick, and as JSON', async () => {
    const design = '.changebook/hello-name/openspec/design.md';
    repo.write(
      design,
      repo.read(design).replace('( ) Yes, fall back', '(*) Yes, fall back'),
    );
    await publishV1();
    server.comment('hello-name', {
      version: 1,
      target: 'openspec:design#open-questions~1',
      body: 'An empty name is a mistake.',
      choice: { option: 'yes-fall-back' },
    });
    server.review('hello-name', { verdict: 'request-changes' });
    const listed = await run(['comments']);
    expect(listed.code, listed.stderr).toBe(0);
    expect(listed.stdout).toContain(
      [
        '  open  design "Open Questions", item 1',
        '  ref: openspec:design#open-questions~1',
        '  decision: Should an empty name (--name "") fall back to the world too?',
        '    (x) Yes, fall back            <- picked (recommended)',
        '    ( ) No, greet the empty name',
        '  Owner:',
        '    An empty name is a mistake.',
      ].join('\n'),
    );
    const json = JSON.parse((await run(['comments', '--json'])).stdout) as {
      threads: unknown[];
    };
    expect(json.threads[0]).toMatchObject({
      choice: { option: 'yes-fall-back', label: 'Yes, fall back' },
      anchor: { options: [{ id: 'yes-fall-back', recommended: true }, {}] },
      decision: {
        chosen: 'yes-fall-back',
        recommended: 'yes-fall-back',
        options: [
          { id: 'yes-fall-back', recommended: true, chosen: true },
          {
            id: 'no-greet-the-empty-name',
            recommended: false,
            chosen: false,
          },
        ],
      },
    });
  });

  it('resolves a question at once with a reply, and sets the status', async () => {
    await publishV1();
    const thread = server.comment('hello-name', {
      version: 1,
      target: 'bundle',
      body: 'Is the guard enough?',
    });
    const resolved = await run([
      'resolve',
      thread.id,
      '--reply',
      'It is covered by the existing guard.',
    ]);
    expect(resolved.code, resolved.stderr).toBe(0);
    const stored = server.bundles.get('hello-name')?.threads[0];
    expect(stored?.state).toBe('resolved');
    expect(stored?.replies.map((r) => [r.kind, r.body])).toEqual([
      ['reply', 'It is covered by the existing guard.'],
      ['resolved', ''],
    ]);
    expect((await run(['status', 'merged'])).code).toBe(0);
    expect(server.bundles.get('hello-name')?.status).toBe('merged');
    expect((await run(['status', 'approved'])).code).toBe(2);
  });
});

describe('pull', () => {
  it('unpacks a version, but not over unpublished work without --force', async () => {
    await publishV1();
    repo.write('.changebook/hello-name/walkthrough.md', '# Changed\n');
    const refused = await run(['pull']);
    expect(refused.code).toBe(1);
    const forced = await run(['pull', '--force']);
    expect(forced.code, forced.stderr).toBe(0);
    expect(repo.read('.changebook/hello-name/walkthrough.md')).toContain(
      '# Greet someone by name',
    );
    expect((await run(['pull'])).code).toBe(0); // unchanged since the pull
  });
});

describe('a round of feedback from end to end', () => {
  it('publishes v1, waits for the review, answers it and publishes v2 that resolves the thread', async () => {
    await publishV1();
    const waiting = run(['comments', '--wait', '5']);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const thread = server.comment('hello-name', {
      version: 1,
      target: 'walk:first-the-greeting-takes-a-name/1',
      body: 'Should an empty name fall back too?',
    });
    server.comment('hello-name', {
      version: 1,
      target: 'patch:src/greet.ts#L4-L7',
      body: 'Fine.',
    });
    server.review('hello-name', {
      verdict: 'request-changes',
      body: 'Nearly.',
    });
    const waited = await waiting;
    expect(waited.code, waited.stderr).toBe(0);
    expect(waited.stdout).toMatch(
      /^review 1 on v1: request-changes by Owner \(2 threads\)\nNearly\./,
    );
    expect(waited.stdout).toContain('Should an empty name fall back too?');
    expect(waited.stdout).toContain('Fine.');
    expect(
      JSON.parse(repo.read('.changebook/hello-name/.state.json')),
    ).toMatchObject({ seenRound: 1 });
    expect((await run(['comments', '--wait', '1'])).stdout).toBe(
      'no feedback yet\n',
    );

    expect(
      (await run(['address', thread.id, 'Done: it falls back too.'])).code,
    ).toBe(0);
    const second = await run([
      'publish',
      '--note',
      'An empty name falls back as well.',
    ]);
    expect(second.code, second.stderr).toBe(0);
    const stored = server.bundles.get('hello-name');
    expect(stored?.versions).toHaveLength(2);
    expect(stored?.threads.find((t) => t.id === thread.id)).toMatchObject({
      state: 'resolved',
      resolvedIn: 2,
    });
    const json = JSON.parse(
      repo.read('.changebook/hello-name/bundle.json'),
    ) as Record<string, unknown>;
    expect(json['addresses']).toBeUndefined();
    expect(json['versionNote']).toBeUndefined();
  });
});
