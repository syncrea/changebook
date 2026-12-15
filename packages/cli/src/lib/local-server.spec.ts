import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { tempDir } from '../testing/repo.spec-support.js';
import {
  ensurePassphrase,
  isLoopback,
  localDataDir,
  localServerUrl,
  localUrl,
} from './local-server.js';

describe('the local server’s places', () => {
  it.each([
    [{ CHANGEBOOK_DATA: '/srv/cb', XDG_DATA_HOME: '/x' }, 'linux', '/srv/cb'],
    [{ XDG_DATA_HOME: '/x', HOME: '/home/a' }, 'linux', '/x/changebook'],
    [
      { XDG_DATA_HOME: '', HOME: '/home/a' },
      'linux',
      '/home/a/.local/share/changebook',
    ],
    [{ HOME: '/Users/a' }, 'darwin', '/Users/a/.local/share/changebook'],
    [
      { LOCALAPPDATA: '/c/Users/a/AppData/Local', HOME: '/c/Users/a' },
      'win32',
      '/c/Users/a/AppData/Local/changebook',
    ],
  ] as const)('keeps the data of %o on %s in %s', (env, platform, dir) => {
    expect(localDataDir({ env, platform })).toBe(dir);
  });

  it.each([
    ['127.0.0.1', 4380, 'http://127.0.0.1:4380'],
    ['0.0.0.0', 4380, 'http://127.0.0.1:4380'],
    ['::', 5000, 'http://[::1]:5000'],
    ['192.168.1.5', 4380, 'http://192.168.1.5:4380'],
  ])('reaches %s:%i at %s', (host, port, url) => {
    expect(localUrl(host, port)).toBe(url);
  });

  it.each([
    ['127.0.0.1', true],
    ['127.1.2.3', true],
    ['localhost', true],
    ['::1', true],
    ['0.0.0.0', false],
    ['::', false],
    ['192.168.1.5', false],
    ['127.0.0.1.example.org', false],
  ])('counts %s as loopback: %s', (host, loopback) => {
    expect(isLoopback(host)).toBe(loopback);
  });

  it('finds the address serve recorded, and the default without one or with a damaged file', async () => {
    const dir = tempDir();
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    expect(await localServerUrl(dir)).toBe('http://127.0.0.1:4380');
    writeFileSync(join(dir, 'server.json'), '{"url":"http://127.0.0.1:5123/"}');
    expect(await localServerUrl(dir)).toBe('http://127.0.0.1:5123');
    writeFileSync(join(dir, 'server.json'), '{"url":"file:///etc/passwd"}');
    expect(await localServerUrl(dir)).toBe('http://127.0.0.1:4380');
    writeFileSync(join(dir, 'server.json'), 'not json');
    expect(await localServerUrl(dir)).toBe('http://127.0.0.1:4380');
  });

  it('makes a random passphrase once, readable by the owner alone, and keeps it', async () => {
    const top = tempDir();
    onTestFinished(() => rmSync(top, { recursive: true, force: true }));
    const dir = join(top, 'deep', 'data');
    const file = await ensurePassphrase(dir);
    const first = readFileSync(file, 'utf8');
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}\n$/);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    await ensurePassphrase(dir);
    expect(readFileSync(file, 'utf8')).toBe(first);
    const other = await ensurePassphrase(join(top, 'other'));
    expect(readFileSync(other, 'utf8')).not.toBe(first);
  });
});
