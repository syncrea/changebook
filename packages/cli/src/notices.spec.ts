import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { tempDir } from './testing/repo.spec-support.js';

const ROOT = join(import.meta.dirname, '../../..');
const SCRIPT = join(ROOT, 'scripts/third-party-notices.mjs');

const check = (root?: string) =>
  spawnSync('node', root === undefined ? [SCRIPT] : [SCRIPT, root], {
    encoding: 'utf8',
  });

describe('the licences changebook ships (add-public-release D2)', () => {
  it('are all on the allowlist', () => {
    const run = check();
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
  });

  it('refuses a licence nobody decided on, naming the package', () => {
    const root = tempDir();
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const add = (name: string, license: string, dev = false) => {
      mkdirSync(join(root, 'node_modules', name), { recursive: true });
      writeFileSync(
        join(root, 'node_modules', name, 'package.json'),
        JSON.stringify({ name, version: '1.0.0', license }),
      );
      return [`node_modules/${name}`, { version: '1.0.0', license, dev }];
    };
    writeFileSync(
      join(root, 'package-lock.json'),
      JSON.stringify({
        packages: Object.fromEntries([
          ['', {}],
          add('fine', '(MPL-2.0 OR Apache-2.0)'),
          add('copyleft', 'GPL-3.0-only'),
          add('tooling', 'GPL-3.0-only', true),
        ]),
      }),
    );
    const run = check(root);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('copyleft@1.0.0 has the licence GPL-3.0-only');
    expect(run.stderr).not.toContain('tooling');
    expect(run.stderr).not.toContain('fine');
  });
});
