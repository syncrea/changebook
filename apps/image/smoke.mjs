// The image's smoke check (add-deployment D5): `npx nx smoke image` builds the image (target `docker-build`) and runs
// this. It starts a container with a test passphrase on a fresh anonymous /data volume, waits for its health,
// logs in, creates a token, publishes the example's versions 1 and 2 with fetch, reads them back and compares them,
// checks the page's headers, publishes once more with the built CLI (plugin/bin/changebook), restarts the container
// to see the data and the token survive, and removes everything it started. It also checks that the licence and the
// notices are in /app. The container runs with the stack's limit of 512 MB of memory; into it the built CLI publishes
// a change of 2 000 files (scripts/make-large-bundle.mjs) in two versions with a thread on the first, and the check
// reads a version, its threads and the comparison (lean-version-index 6.2). Needs Docker; `npm test` does not run it.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createToken, publishExamples } from './publish-examples.mjs';
import {
  commitLargeV2,
  LARGE_ID,
  makeLargeChange,
  MOVED,
} from '../../scripts/make-large-bundle.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const IMAGE = process.env.CHANGEBOOK_IMAGE ?? 'changebook:dev';
const PASSPHRASE = 'smoke-check-passphrase';
const EXAMPLES = join(ROOT, 'examples');
const CLI = join(ROOT, 'plugin', 'bin', 'changebook');
const HEALTH_TIMEOUT_MS = 60_000;
/** The stack's memory limit (the image sets the heap to fit it). */
const MEMORY = '512m';

const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8' }).trim();
/** A container's log, stdout and stderr together (the API reports a bad start on stderr). */
const containerLogs = (container, ...args) => {
  const logs = spawnSync('docker', ['logs', ...args, container], {
    encoding: 'utf8',
  });
  return `${logs.stdout}${logs.stderr}`;
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const step = (text) => console.log(`smoke: ${text}`);

/** Throws with `message` unless `condition` holds. */
const check = (condition, message) => {
  if (!condition) throw new Error(message);
};

/**
 * Fetches and throws unless the status is `expected`. Every request takes a new connection: the CLI's runs block this
 * process for longer than the server keeps an idle one (72 s), and fetch would then reuse one that is already closed.
 */
const expectStatus = async (url, init, expected, what) => {
  let answer;
  try {
    answer = await fetch(url, {
      ...init,
      headers: { ...init.headers, connection: 'close' },
    });
  } catch (error) {
    // fetch says only "fetch failed"; the cause names what happened (a reset, a refused connection, a timeout).
    const cause = error instanceof Error ? error.cause : undefined;
    const detail =
      cause instanceof Error
        ? `${'code' in cause ? `${String(cause.code)}: ` : ''}${cause.message}`
        : '';
    throw new Error(
      `${what}: ${error instanceof Error ? error.message : String(error)}${detail ? ` (${detail})` : ''}`,
      { cause: error },
    );
  }
  if (answer.status !== expected) {
    const text = await answer.text().catch(() => '');
    throw new Error(
      `${what}: expected ${expected}, got ${answer.status} ${text.slice(0, 300)}`,
    );
  }
  return answer;
};

/** Waits until Docker reports the container healthy; fails with its last health output otherwise. */
const waitHealthy = async (container) => {
  const until = Date.now() + HEALTH_TIMEOUT_MS;
  for (;;) {
    const state = JSON.parse(
      docker('inspect', '--format', '{{json .State}}', container),
    );
    if (state.Health?.Status === 'healthy') return;
    if (!state.Running || Date.now() > until) {
      const last = state.Health?.Log?.at(-1)?.Output?.trim();
      const logs = containerLogs(container, '--tail', '30');
      throw new Error(
        `container not healthy (${state.Running ? state.Health?.Status : `exited ${state.ExitCode}`})` +
          `${last ? `; last check: ${last}` : ''}\n${logs}`,
      );
    }
    await sleep(1000);
  }
};

/** Without a passphrase the container stops with a message naming the variable. */
const checkNoPassphrase = async () => {
  const name = `changebook-smoke-nopass-${process.pid}`;
  try {
    docker('run', '-d', '--name', name, IMAGE);
    const until = Date.now() + 20_000;
    while (
      JSON.parse(docker('inspect', '--format', '{{json .State.Running}}', name))
    ) {
      check(
        Date.now() < until,
        'without a passphrase the container keeps running',
      );
      await sleep(500);
    }
    const code = Number(
      docker('inspect', '--format', '{{.State.ExitCode}}', name),
    );
    const output = containerLogs(name);
    check(code !== 0, 'without a passphrase the container exits with 0');
    check(
      /CHANGEBOOK_PASSPHRASE/.test(output),
      `the exit message does not name CHANGEBOOK_PASSPHRASE: ${output}`,
    );
  } finally {
    execFileSync('docker', ['rm', '-f', '-v', name], { stdio: 'ignore' });
  }
};

/** The licence, the notice and the web's third-party notices are in /app (add-public-release D2). */
const checkNotices = (container) => {
  for (const file of [
    'LICENSE',
    'NOTICE',
    'THIRD_PARTY_NOTICES-web.txt',
    // The fonts' licence (OFL-1.1) travels with the fonts, in the web's files.
    'web/licenses/geist/LICENSE',
    'web/licenses/geist-mono/LICENSE',
  ]) {
    const test = spawnSync(
      'docker',
      ['exec', container, 'test', '-s', `/app/${file}`],
      { encoding: 'utf8' },
    );
    check(test.status === 0, `the image has no /app/${file}`);
  }
  const notices = docker(
    'exec',
    container,
    'cat',
    '/app/THIRD_PARTY_NOTICES-web.txt',
  );
  check(
    notices.includes('@angular/core'),
    "the web's notices do not name @angular/core",
  );
};

/** The web's index, a deep link and the page's headers (add-api D9). */
const checkWeb = async (base) => {
  for (const path of ['/', '/c/hello-name']) {
    const page = await expectStatus(
      new URL(path, base),
      {},
      200,
      `GET ${path}`,
    );
    check(
      page.headers.get('content-type')?.startsWith('text/html'),
      `${path} is not HTML`,
    );
    check(
      (await page.text()).includes('<app-root'),
      `${path} is not the web's index`,
    );
    const csp = page.headers.get('content-security-policy') ?? '';
    for (const part of [
      "default-src 'self'",
      "script-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
    ]) {
      check(csp.includes(part), `${path}: the CSP lacks ${part} (${csp})`);
    }
    check(
      page.headers.get('x-content-type-options') === 'nosniff',
      `${path}: no nosniff`,
    );
    check(
      page.headers.get('referrer-policy') === 'no-referrer',
      `${path}: no Referrer-Policy no-referrer`,
    );
  }
};

/** Logs in like the web (wrong, then right passphrase) and reads the session. */
const checkLogin = async (base) => {
  const login = (passphrase) =>
    fetch(new URL('/api/session', base), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-changebook': '1',
        origin: base,
      },
      body: JSON.stringify({ passphrase }),
    });
  check(
    (await login('not-the-passphrase')).status === 401,
    'a wrong passphrase is not refused with 401',
  );
  const ok = await login(PASSPHRASE);
  check(ok.status === 204, `login answered ${ok.status}`);
  const cookie = ok.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  check(cookie.includes('changebook_session='), 'login set no session cookie');
  const who = await expectStatus(
    new URL('/api/session', base),
    { headers: { cookie } },
    200,
    'GET /api/session',
  );
  check((await who.json()).kind === 'session', 'the session is not a session');
};

/** Reads what was published: the list, a version, a file, the archive and the comparison. */
const checkReads = async (base, token, id, comment) => {
  const headers = { authorization: `Bearer ${token}` };
  const get = (path, what) =>
    expectStatus(new URL(path, base), { headers }, 200, what);
  const { bundles } = await (await get('/api/bundles', 'the list')).json();
  const listed = bundles.find((b) => b.id === id);
  check(
    listed?.latestVersion === 2,
    `the list shows ${id} at version ${listed?.latestVersion}`,
  );
  const version = await (
    await get(`/api/bundles/${id}/versions/2`, 'version 2')
  ).json();
  check(version.bundle?.version === 2, 'version 2 is not version 2');
  const file = await get(
    `/api/bundles/${id}/versions/2/files/walkthrough.md`,
    'a file of version 2',
  );
  check(
    (await file.text()).startsWith('# Greet someone by name'),
    'the walkthrough is not the example',
  );
  check(
    file.headers.get('content-security-policy')?.includes('sandbox'),
    "a bundle's file is not sandboxed",
  );
  const archive = await get(
    `/api/bundles/${id}/versions/1/archive`,
    'the archive of version 1',
  );
  check(
    archive.headers.get('content-type')?.includes('gzip'),
    'the archive is not gzip',
  );
  await get(
    `/api/bundles/${id}/compare?from=1&to=2`,
    'the comparison of 1 and 2',
  );
  const { threads } = await (
    await get(`/api/bundles/${id}/comments?state=all`, 'the threads')
  ).json();
  const thread = threads.find((t) => t.id === comment);
  check(
    thread?.state === 'resolved' && thread.resolvedIn === 2,
    'the comment version 2 answered is not resolved in 2',
  );
};

/** Publishes version 3 with the built CLI from a throwaway repository, as an agent would. */
const publishWithCli = (base, token, id) => {
  check(
    (() => {
      try {
        return readFileSync(CLI).length > 0;
      } catch {
        return false;
      }
    })(),
    `no built CLI at ${CLI} (npx nx build cli)`,
  );
  const work = mkdtempSync(join(tmpdir(), 'changebook-smoke-cli-'));
  try {
    const repo = join(work, 'repo');
    mkdirSync(repo);
    execFileSync('git', ['init', '-q', repo]);
    const env = {
      ...process.env,
      CHANGEBOOK_URL: base,
      CHANGEBOOK_TOKEN: token,
      XDG_CONFIG_HOME: join(work, 'config'),
    };
    delete env.CHANGEBOOK_PASSPHRASE;
    const cli = (args) =>
      execFileSync(process.execPath, [CLI, ...args], {
        cwd: repo,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
      });
    // An agent continues a published change from the server's latest version (add-plan-phase D9): publishing
    // from a folder that never pulled it is refused.
    process.stdout.write(cli(['pull', id]));
    // `changebook publish [--bundle <id>] --note <text>` (add-cli D9): it checks /api/meta, uploads the next
    // version and prints `published <id> v<n>: <url>`.
    const printed = cli([
      'publish',
      '--bundle',
      id,
      '--note',
      'Published by the smoke check with the CLI.',
    ]);
    process.stdout.write(printed);
    check(
      printed.trim() === `published ${id} v3: ${base}/c/${id}/v/3`,
      `the CLI printed ${printed}`,
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

/** The container's memory use as Docker reports it, e.g. `98.5MiB / 512MiB`. */
const memoryUse = (container) =>
  docker('stats', '--no-stream', '--format', '{{.MemUsage}}', container);

/**
 * Publishes a change of 2 000 files with the built CLI in two versions, a thread on the first that the second moves,
 * and reads version 2, the threads and the comparison; the container must neither run out of memory nor restart.
 */
const checkLargeChange = async (base, token, container) => {
  const work = mkdtempSync(join(tmpdir(), 'changebook-smoke-large-'));
  try {
    const dir = join(work, 'large');
    const env = {
      ...process.env,
      CHANGEBOOK_URL: base,
      CHANGEBOOK_TOKEN: token,
      CHANGEBOOK_AUTHOR: 'smoke',
      XDG_CONFIG_HOME: join(work, 'config'),
    };
    delete env.CHANGEBOOK_PASSPHRASE;
    // Quiet unless it fails: `check` warns that the walkthrough names 2 of the 2 000 files.
    const cli = (args) =>
      execFileSync(process.execPath, [CLI, ...args], {
        cwd: dir,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    const headers = {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    };
    const get = async (path, what) =>
      (await expectStatus(new URL(path, base), { headers }, 200, what)).json();

    makeLargeChange(dir, { env });
    process.stdout.write(cli(['publish']));
    step(`version 1 published; memory ${memoryUse(container)}`);
    const target = `patch:${MOVED}#L10`;
    await expectStatus(
      new URL(`/api/bundles/${LARGE_ID}/comments`, base),
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ version: 1, target, body: 'On line 10.' }),
      },
      201,
      'a thread on version 1',
    );
    commitLargeV2(dir, { env });
    process.stdout.write(cli(['publish', '--note', 'Moves a module down.']));
    step(`version 2 published; memory ${memoryUse(container)}`);

    const version = await get(
      `/api/bundles/${LARGE_ID}/versions/2`,
      'version 2 of the large change',
    );
    check(
      version.bundle?.version === 2,
      'version 2 of the large change is not version 2',
    );
    const { threads } = await get(
      `/api/bundles/${LARGE_ID}/comments?state=all`,
      'the threads of the large change',
    );
    const placement = threads[0]?.placement;
    check(
      threads.length === 1 &&
        placement?.version === 2 &&
        placement.result === 'moved' &&
        placement.target === `patch:${MOVED}#L12`,
      `the thread is not placed on line 12 of version 2: ${JSON.stringify(placement)}`,
    );
    const comparison = await get(
      `/api/bundles/${LARGE_ID}/compare?from=1&to=2`,
      'the comparison of the large change',
    );
    check(
      JSON.stringify(comparison).includes(MOVED),
      'the comparison does not name the module version 2 changed',
    );
    const state = JSON.parse(
      docker('inspect', '--format', '{{json .State}}', container),
    );
    check(
      state.Running && !state.OOMKilled && state.Restarting === false,
      `the container did not hold up: ${JSON.stringify(state)}`,
    );
    check(
      docker('inspect', '--format', '{{.RestartCount}}', container) === '0',
      'the container restarted',
    );
    step(
      `read back version 2, the thread, the comparison; memory ${memoryUse(container)}`,
    );
  } catch (error) {
    // What the container did matters more than the request that noticed it: its state and its last words.
    const state = spawnSync(
      'docker',
      ['inspect', '--format', '{{json .State}}', container],
      { encoding: 'utf8' },
    ).stdout.trim();
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}\ncontainer state: ${state}\n${containerLogs(container, '--tail', '40')}`,
      { cause: error },
    );
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

const main = async () => {
  step(`image ${IMAGE}`);
  step('no passphrase: the container exits naming the variable');
  await checkNoPassphrase();

  const container = `changebook-smoke-${process.pid}`;
  try {
    docker(
      'run',
      '-d',
      '--name',
      container,
      '--memory',
      MEMORY,
      '-e',
      `CHANGEBOOK_PASSPHRASE=${PASSPHRASE}`,
      '-p',
      '127.0.0.1::8080',
      IMAGE,
    );
    const base = `http://${docker('port', container, '8080/tcp').split('\n')[0]}`;
    step(`started ${container} at ${base}; waiting for health`);
    await waitHealthy(container);

    const meta = await (
      await expectStatus(new URL('/api/meta', base), {}, 200, 'GET /api/meta')
    ).json();
    step(
      `meta: server ${meta.serverVersion}, API ${meta.apiVersion}, formats ${meta.formats}`,
    );
    await expectStatus(
      new URL('/api/bundles', base),
      {},
      401,
      'GET /api/bundles without credentials',
    );

    step('the licence and the notices in /app');
    checkNotices(container);
    step('the web: index, deep link, headers');
    await checkWeb(base);
    step('login');
    await checkLogin(base);
    const token = await createToken(base, PASSPHRASE, 'smoke');
    step('publish the example, versions 1 and 2');
    const { id, comment } = await publishExamples({
      server: base,
      token,
      examples: EXAMPLES,
    });
    step('read back: list, version, file, archive, comparison, threads');
    await checkReads(base, token, id, comment);
    step('publish version 3 with the built CLI');
    publishWithCli(base, token, id);
    step(`a change of 2 000 files within ${MEMORY}`);
    await checkLargeChange(base, token, container);

    step('restart: data and token survive');
    docker('restart', container);
    const restarted = `http://${docker('port', container, '8080/tcp').split('\n')[0]}`;
    await waitHealthy(container);
    const after = await expectStatus(
      new URL(`/api/bundles/${id}`, restarted),
      { headers: { authorization: `Bearer ${token}` } },
      200,
      'the change after a restart',
    );
    check(
      (await after.json()).latestVersion === 3,
      'the change lost a version in the restart',
    );
    step('ok');
  } finally {
    execFileSync('docker', ['rm', '-f', '-v', container], { stdio: 'ignore' });
  }
};

main().catch((error) => {
  console.error(
    `smoke: FAILED: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
