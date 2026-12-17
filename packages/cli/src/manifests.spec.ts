import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { tempDir } from './testing/repo.spec-support.js';

const ROOT = join(import.meta.dirname, '../../..');
const SYNC = join(ROOT, 'scripts/version-sync.mjs');

const sync = (...args: string[]) =>
  spawnSync('node', [SYNC, ...args], { encoding: 'utf8' });

const writeJson = (root: string, file: string, json: unknown): void => {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), JSON.stringify(json, null, 2));
};
const readJson = (root: string, file: string): unknown =>
  JSON.parse(readFileSync(join(root, file), 'utf8'));

describe('one version for the whole product (add-public-release D6)', () => {
  it('is what every manifest of the workspace says', () => {
    const run = sync('--check');
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });

  it('is written into every manifest present by the version-sync step', () => {
    const root = tempDir();
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    writeJson(root, 'packages/cli/package.json', { version: '0.4.0' });
    writeJson(root, 'apps/api/package.json', { version: '0.0.1' });
    writeJson(root, 'package-lock.json', {
      packages: { 'apps/api': { name: '@changebook/api', version: '0.0.1' } },
    });
    writeJson(root, 'plugin/.claude-plugin/plugin.json', { version: '0.3.0' });
    writeJson(root, '.claude-plugin/marketplace.json', {
      metadata: { version: '0.3.0' },
      plugins: [
        { name: 'changebook', version: '0.3.0' },
        { name: 'other', version: '9.9.9' },
      ],
    });

    const before = sync('--check', '--root', root);
    expect(before.status).toBe(1);
    expect(before.stderr).toContain('plugin/.claude-plugin/plugin.json: 0.3.0');

    expect(sync('0.4.0', '--root', root).status).toBe(0);
    expect(sync('--check', '--root', root).status).toBe(0);
    expect(readJson(root, 'apps/api/package.json')).toEqual({
      version: '0.4.0',
    });
    expect(readJson(root, 'package-lock.json')).toEqual({
      packages: { 'apps/api': { name: '@changebook/api', version: '0.4.0' } },
    });
    expect(readJson(root, 'plugin/.claude-plugin/plugin.json')).toEqual({
      version: '0.4.0',
    });
    expect(readJson(root, '.claude-plugin/marketplace.json')).toEqual({
      metadata: { version: '0.4.0' },
      plugins: [
        { name: 'changebook', version: '0.4.0' },
        { name: 'other', version: '9.9.9' },
      ],
    });
  });
});
