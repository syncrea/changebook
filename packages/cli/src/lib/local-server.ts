import { randomBytes } from 'node:crypto';
import { mkdir, open, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

import { writeAtomic } from './bundle-folder.js';
import type { Context } from './context.js';

/** The npm package of the CLI with the server and the web (add-agent-portability D1). */
export const NPM_PACKAGE = '@syncrea/changebook';

/** Where `changebook serve` listens unless told otherwise (add-agent-portability D2). */
export const LOCAL_HOST = '127.0.0.1';
export const LOCAL_PORT = 4380;

/** The server's address in `<data>/server.json`, written by `changebook serve` (D4). */
const serverFileSchema = z.object({ url: z.url({ protocol: /^https?$/ }) });

/** The environment and platform the local paths depend on. */
export type LocalEnv = Pick<Context, 'env'> & {
  readonly platform?: NodeJS.Platform;
};

/**
 * The data folder of the local server: `CHANGEBOOK_DATA` when set, else `$XDG_DATA_HOME/changebook`
 * (`~/.local/share/changebook`), on Windows `%LOCALAPPDATA%\changebook`.
 */
export const localDataDir = ({
  env,
  platform = process.platform,
}: LocalEnv): string => {
  const given = env['CHANGEBOOK_DATA'];
  if (given !== undefined && given !== '') return given;
  const home = env['HOME'] ?? env['USERPROFILE'] ?? homedir();
  if (platform === 'win32')
    return join(
      env['LOCALAPPDATA'] ?? join(home, 'AppData', 'Local'),
      'changebook',
    );
  const xdg = env['XDG_DATA_HOME'];
  return join(
    xdg !== undefined && xdg !== '' ? xdg : join(home, '.local', 'share'),
    'changebook',
  );
};

/** The local server's passphrase file. */
export const passphraseFile = (dataDir: string): string =>
  join(dataDir, 'passphrase');

/** The file with the local server's address. */
export const serverFile = (dataDir: string): string =>
  join(dataDir, 'server.json');

/** The URL of a host and port as a browser and the CLI reach it (a wildcard host on loopback). */
export const localUrl = (host: string, port: number): string => {
  const reach = host === '0.0.0.0' ? LOCAL_HOST : host === '::' ? '::1' : host;
  return `http://${reach.includes(':') ? `[${reach}]` : reach}:${port}`;
};

/** True for a host only this machine can reach. */
export const isLoopback = (host: string): boolean =>
  host === 'localhost' ||
  host === '::1' ||
  host === '[::1]' ||
  /^127(\.\d{1,3}){3}$/.test(host);

/** The local server's address: the one `serve` recorded in the data folder, else the default. */
export const localServerUrl = async (dataDir: string): Promise<string> => {
  const fallback = localUrl(LOCAL_HOST, LOCAL_PORT);
  let text: string;
  try {
    text = await readFile(serverFile(dataDir), 'utf8');
  } catch {
    return fallback;
  }
  try {
    const parsed = serverFileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.url.replace(/\/+$/, '') : fallback;
  } catch {
    return fallback;
  }
};

/** Records the local server's address for the CLI (D4). */
export const writeServerFile = (dataDir: string, url: string): Promise<void> =>
  writeAtomic(serverFile(dataDir), `${JSON.stringify({ url }, null, 2)}\n`);

/** The local server's passphrase, read by the same user; undefined when there is no readable file. */
export const readLocalPassphrase = async (
  dataDir: string,
): Promise<string | undefined> => {
  try {
    const text = (await readFile(passphraseFile(dataDir), 'utf8')).replace(
      /\r?\n$/,
      '',
    );
    return text === '' ? undefined : text;
  } catch {
    return undefined;
  }
};

/**
 * Makes the data folder and, on a first start, the passphrase: 32 random bytes, base64url, in a file only the owner
 * reads (0600, created exclusively, so a concurrent start never overwrites it). Answers the file's path; the
 * passphrase itself is never returned or printed.
 */
export const ensurePassphrase = async (dataDir: string): Promise<string> => {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = passphraseFile(dataDir);
  try {
    const handle = await open(file, 'wx', 0o600);
    try {
      await handle.writeFile(`${randomBytes(32).toString('base64url')}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  return file;
};
