// `changebook token` against the real API: a token for an agent elsewhere, the list and revoking.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import {
  startApiServer,
  type ApiServer,
} from '../testing/api-server.spec-support.js';
import { repository, type Repository } from '../testing/repo.spec-support.js';

const PASSPHRASE = 'a long test passphrase';

let repo: Repository;
let server: ApiServer;
let env: Record<string, string | undefined>;

beforeEach(async () => {
  server = await startApiServer(PASSPHRASE);
  repo = repository();
  env = { CHANGEBOOK_URL: server.url, CHANGEBOOK_PASSPHRASE: PASSPHRASE };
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

/** The snippet `token --name` prints: its two variables. */
const snippetOf = (stdout: string): Record<string, string> =>
  Object.fromEntries(
    stdout
      .trim()
      .split('\n')
      .map((line) => {
        const at = line.indexOf('=');
        return [line.slice(0, at), line.slice(at + 1)];
      }),
  );

describe('changebook token', () => {
  it('makes a named token and prints only CHANGEBOOK_URL and CHANGEBOOK_TOKEN on stdout, storing nothing', async () => {
    const made = await run(['token', '--name', 'container-agent']);
    expect(made.code, made.stderr).toBe(0);
    const snippet = snippetOf(made.stdout);
    expect(Object.keys(snippet)).toEqual([
      'CHANGEBOOK_URL',
      'CHANGEBOOK_TOKEN',
    ]);
    expect(snippet['CHANGEBOOK_URL']).toBe(server.url);
    expect(snippet['CHANGEBOOK_TOKEN']).toMatch(/^cbt_/);
    expect(made.stderr).toContain('token container-agent');
    expect(made.stderr).toContain('shown this once');
    // The address is this machine's own: the hint names --host.
    expect(made.stderr).toContain('--host');
    expect(made.stderr).not.toContain(snippet['CHANGEBOOK_TOKEN']);
    expect(made.stdout + made.stderr).not.toContain(PASSPHRASE);
    expect(
      existsSync(
        join(
          repo.env['XDG_CONFIG_HOME'] as string,
          'changebook/credentials.json',
        ),
      ),
    ).toBe(false);
    expect((await server.tokens()).map((t) => t.name)).toEqual([
      'container-agent',
    ]);

    // The agent elsewhere works with the two variables alone.
    const asAgent = await run(['token', 'list'], {
      ...snippet,
      CHANGEBOOK_PASSPHRASE: undefined,
    });
    expect(asAgent.code, asAgent.stderr).toBe(0);
    expect(asAgent.stdout).toContain('container-agent');
  });

  it('asks the passphrase (hidden) without one, and answers JSON with --json', async () => {
    const made = await run(
      ['token', '--name', 'ci', '--json'],
      { CHANGEBOOK_PASSPHRASE: undefined },
      `${PASSPHRASE}\n`,
    );
    expect(made.code, made.stderr).toBe(0);
    expect(JSON.parse(made.stdout)).toEqual({
      server: server.url,
      id: expect.any(String),
      name: 'ci',
      token: expect.stringMatching(/^cbt_/),
      createdAt: expect.any(String),
    });
    expect(made.stdout + made.stderr).not.toContain(PASSPHRASE);
  });

  it('needs the agent’s name, and says so', async () => {
    const none = await run(['token']);
    expect(none.code).toBe(2);
    expect(none.stderr).toContain('changebook token --name <agent>');
    const wrong = await run(['token', '--name', 'x'], {
      CHANGEBOOK_PASSPHRASE: 'not the passphrase',
    });
    expect(wrong.code).toBe(3);
    expect(wrong.stderr).toContain('passphrase was wrong');
  });

  it('lists the tokens with names, ids and times, never their values', async () => {
    const made = await run(['token', '--name', 'box-a']);
    const token = snippetOf(made.stdout)['CHANGEBOOK_TOKEN'] as string;
    const listed = await run(['token', 'list']);
    expect(listed.code, listed.stderr).toBe(0);
    const [info] = (await server.tokens()).filter((t) => t.name === 'box-a');
    expect(listed.stdout).toContain(
      `box-a  ${info?.id}  made ${info?.createdAt}`,
    );
    expect(listed.stdout).not.toContain(token);
    const json = await run(['token', 'list', '--json']);
    expect(json.code, json.stderr).toBe(0);
    const parsed = JSON.parse(json.stdout) as {
      tokens: { name: string; id: string }[];
    };
    expect(parsed.tokens.map((t) => t.name)).toContain('box-a');
    expect(json.stdout).not.toContain(token);
  });

  it('revokes a token by name or by id; the revoked one is refused with a clear message', async () => {
    const made = await run(['token', '--name', 'box-a']);
    const snippet = snippetOf(made.stdout);
    const revoked = await run(['token', 'revoke', 'box-a']);
    expect(revoked.code, revoked.stderr).toBe(0);
    expect(revoked.stdout).toContain('revoked token box-a');
    expect((await server.tokens()).map((t) => t.name)).not.toContain('box-a');

    const refused = await run(['token', 'list'], {
      ...snippet,
      CHANGEBOOK_PASSPHRASE: undefined,
    });
    expect(refused.code).toBe(3);
    expect(refused.stderr).toContain(
      `${server.url} refused CHANGEBOOK_TOKEN (revoked, or the server's passphrase changed)`,
    );

    await run(['token', '--name', 'twin']);
    await run(['token', '--name', 'twin']);
    const twins = await run(['token', 'revoke', 'twin']);
    expect(twins.code).toBe(2);
    expect(twins.stderr).toContain('2 tokens are named twin');
    const [first] = (await server.tokens()).filter((t) => t.name === 'twin');
    const byId = await run(['token', 'revoke', first?.id ?? '', '--json']);
    expect(byId.code, byId.stderr).toBe(0);
    expect(JSON.parse(byId.stdout)).toEqual({
      revoked: { id: first?.id, name: 'twin' },
    });
    expect(
      (await server.tokens()).filter((t) => t.name === 'twin'),
    ).toHaveLength(1);

    const unknown = await run(['token', 'revoke', 'nobody']);
    expect(unknown.code).toBe(1);
    expect(unknown.stderr).toContain('has no token nobody');
  });

  it('explains itself and its subcommands with --help', async () => {
    const help = await run(['token', '--help']);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain('CHANGEBOOK_TOKEN');
    expect(help.stdout).toContain('list');
    expect(help.stdout).toContain('revoke');
  });
});
