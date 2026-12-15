// Publishes the example change (examples/hello-bundle as version 1, hello-bundle-v2 as version 2) to a changebook
// server, the way an agent would: a token for the passphrase, version 1, a comment on it, version 2 answering that
// comment. Used by a preview's seed (in the image, /app/publish-examples.mjs) and by the smoke check (smoke.mjs).
// Does nothing when the change already has a second version.
//
// Usage: node publish-examples.mjs [--server <url>] [--examples <folder>] [--name <token name>]
//        with the passphrase on stdin (never as an argument). Defaults: http://127.0.0.1:$PORT, the folder
//        `examples` next to this file, the token name `examples`.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

/** The comment version 1 gets, and where; version 2's `addresses` answers it. */
const QUESTION = {
  target: 'patch:src/greet.ts#L1-L2',
  body: 'Should an empty name (`--name ""`) fall back to the world as well?',
};

/** A failed request, with the server's `code` and `message` (never a credential). */
const failed = async (what, answer) => {
  const { code, message } = await answer.json().catch(() => ({}));
  return new Error(
    `${what}: ${answer.status}${code ? ` ${code}` : ''}${message ? `: ${message}` : ''}`,
  );
};

/** Exchanges the passphrase for a named agent token (`POST /api/tokens`). */
export const createToken = async (server, passphrase, name) => {
  const answer = await fetch(new URL('/api/tokens', server), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passphrase, name }),
  });
  if (answer.status !== 201) throw await failed('creating a token', answer);
  return (await answer.json()).token;
};

/** Packs a bundle folder into a tar.gz, with `bundle.json` replaced by `bundle`. */
export const packFolder = (folder, bundle) => {
  const work = mkdtempSync(join(tmpdir(), 'changebook-pack-'));
  try {
    const copy = join(work, 'bundle');
    cpSync(folder, copy, { recursive: true });
    writeFileSync(
      join(copy, 'bundle.json'),
      `${JSON.stringify(bundle, null, 2)}\n`,
    );
    const archive = join(work, 'bundle.tar.gz');
    execFileSync(
      'tar',
      [
        '--format=ustar',
        '--owner=0',
        '--group=0',
        '--numeric-owner',
        '-czf',
        archive,
        '-C',
        copy,
        ...readdirSync(copy).sort(),
      ],
      { stdio: ['ignore', 'ignore', 'inherit'] },
    );
    return readFileSync(archive);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};

/** Publishes one version (`POST /api/bundles/:id/versions`) and returns the server's answer. */
export const publishVersion = async (server, token, folder, changes) => {
  const bundle = {
    ...JSON.parse(readFileSync(join(folder, 'bundle.json'), 'utf8')),
    ...changes,
  };
  const answer = await fetch(
    new URL(`/api/bundles/${encodeURIComponent(bundle.id)}/versions`, server),
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/gzip',
      },
      body: packFolder(folder, bundle),
    },
  );
  if (answer.status !== 201)
    throw await failed(
      `publishing ${bundle.id} version ${bundle.version}`,
      answer,
    );
  return answer.json();
};

/** Publishes the example's two versions; returns the change's id and the comment version 2 answered. */
export const publishExamples = async ({ server, token, examples }) => {
  const v1 = join(examples, 'hello-bundle');
  const v2 = join(examples, 'hello-bundle-v2');
  const { id } = JSON.parse(readFileSync(join(v1, 'bundle.json'), 'utf8'));
  const auth = { authorization: `Bearer ${token}` };
  const bundleUrl = new URL(`/api/bundles/${encodeURIComponent(id)}`, server);

  const existing = await fetch(bundleUrl, { headers: auth });
  if (existing.status !== 200 && existing.status !== 404)
    throw await failed(`reading ${id}`, existing);
  const latest =
    existing.status === 200 ? (await existing.json()).latestVersion : 0;
  if (latest >= 2) {
    console.log(
      `publish-examples: ${id} already has version ${latest}, nothing to do`,
    );
    return { id, comment: undefined };
  }
  if (latest < 1) {
    await publishVersion(server, token, v1, { version: 1 });
    console.log(`publish-examples: ${id} version 1 published`);
  }

  const asked = await fetch(new URL(`${bundleUrl.pathname}/comments`, server), {
    method: 'POST',
    headers: { ...auth, 'content-type': 'application/json' },
    body: JSON.stringify({ version: 1, ...QUESTION }),
  });
  if (asked.status !== 201)
    throw await failed(`commenting on ${id} version 1`, asked);
  const comment = (await asked.json()).id;

  const { addresses = [] } = JSON.parse(
    readFileSync(join(v2, 'bundle.json'), 'utf8'),
  );
  const reply = addresses[0]?.reply ?? 'Done.';
  await publishVersion(server, token, v2, {
    version: 2,
    addresses: [{ comment, reply }],
  });
  console.log(
    `publish-examples: ${id} version 2 published, answering ${comment}`,
  );
  return { id, comment };
};

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      server: {
        type: 'string',
        default: `http://127.0.0.1:${process.env.PORT ?? 8080}`,
      },
      examples: {
        type: 'string',
        default: join(dirname(import.meta.filename), 'examples'),
      },
      name: { type: 'string', default: 'examples' },
    },
  });
  try {
    const passphrase = readFileSync(0, 'utf8').split('\n')[0];
    if (!passphrase) throw new Error('no passphrase on stdin');
    const token = await createToken(values.server, passphrase, values.name);
    await publishExamples({
      server: values.server,
      token,
      examples: values.examples,
    });
  } catch (error) {
    console.error(
      `publish-examples: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
