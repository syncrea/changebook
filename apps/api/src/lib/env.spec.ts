import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LIMITS } from '@changebook/format';

import { readConfig } from './env.js';

const SECRET = 'a passphrase long enough';

describe('reading the environment', () => {
  it('reads every variable, the passphrase from its file without the final line break', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'changebook-env-'));
    try {
      await writeFile(join(dir, 'secret'), `${SECRET}\n`);
      const config = readConfig({
        CHANGEBOOK_DATA: 'tmp/data',
        CHANGEBOOK_PASSPHRASE_FILE: join(dir, 'secret'),
        CHANGEBOOK_TRUST_PROXY: '1',
        CHANGEBOOK_MAX_ARCHIVE_MB: '2',
        PORT: '8080',
      });
      expect(config.ok && config.value).toMatchObject({
        passphrase: SECRET,
        trustProxy: true,
        listen: { host: '127.0.0.1', port: 8080 },
        limits: { archiveBytes: 2 * 1024 * 1024 },
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('never raises the archive limit above the format', () => {
    const config = readConfig({
      CHANGEBOOK_DATA: '/d',
      CHANGEBOOK_PASSPHRASE: SECRET,
      CHANGEBOOK_MAX_ARCHIVE_MB: '999',
    });
    expect(config.ok && config.value.limits.archiveBytes).toBe(
      LIMITS.archiveBytes,
    );
  });

  it.each([
    [
      'a short passphrase',
      { CHANGEBOOK_DATA: '/d', CHANGEBOOK_PASSPHRASE: 'too-short' },
    ],
    ['no passphrase', { CHANGEBOOK_DATA: '/d' }],
    [
      'both sources',
      {
        CHANGEBOOK_DATA: '/d',
        CHANGEBOOK_PASSPHRASE: SECRET,
        CHANGEBOOK_PASSPHRASE_FILE: '/x',
      },
    ],
    ['no data folder', { CHANGEBOOK_PASSPHRASE: SECRET }],
  ])('refuses to start with %s, without naming the passphrase', (_, env) => {
    const config = readConfig(env);
    expect(config.ok).toBe(false);
    expect(JSON.stringify(config)).not.toContain('too-short');
    expect(JSON.stringify(config)).not.toContain(SECRET);
  });
});
