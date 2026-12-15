import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { runIn, tempDir, writeProgram } from '../testing/repo.spec-support.js';
import { installChannel, marketplaceOf } from './self-update.js';

describe('how the CLI was installed', () => {
  const NPM_ROOT = '/usr/lib/node_modules';
  it.each([
    [
      '/home/a/.claude/plugins/cache/syncrea/changebook/0.3.0/bin/changebook',
      {},
      'claude-plugin',
    ],
    [
      '/opt/plugins/changebook/bin/changebook',
      { CLAUDE_PLUGIN_ROOT: '/opt/plugins/changebook' },
      'claude-plugin',
    ],
    [
      '/home/a/.npm/_npx/1a2b/node_modules/@syncrea/changebook/dist/bin/changebook',
      {},
      'npx',
    ],
    [
      `${NPM_ROOT}/@syncrea/changebook/dist/bin/changebook`,
      { CLAUDE_PLUGIN_ROOT: '/opt/plugins/changebook' },
      'npm-global',
    ],
    ['/home/a/src/changebook/plugin/bin/changebook', {}, 'unknown'],
    [
      '/home/a/src/changebook/plugin/bin/changebook',
      { CLAUDE_PLUGIN_ROOT: '/somewhere' },
      'claude-plugin',
    ],
    [
      'C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\@syncrea\\changebook\\dist\\bin\\changebook',
      {},
      'unknown',
    ],
  ] as const)('runs from %s (%o): %s', (cliFile, env, channel) => {
    expect(installChannel({ cliFile, env, npmRoot: NPM_ROOT })).toBe(channel);
  });

  it('updates a plugin from the marketplace it came from, the public one otherwise', () => {
    expect(
      marketplaceOf(
        '/home/a/.claude/plugins/cache/syncrea/changebook/0.3.0/bin/changebook',
      ),
    ).toBe('syncrea');
    expect(marketplaceOf('/opt/plugins/changebook/bin/changebook')).toBe(
      'changebook',
    );
  });
});

describe('self-update', () => {
  let top: string;
  let bin: string;
  let log: string;
  beforeEach(() => {
    top = tempDir();
    bin = join(top, 'bin');
    log = join(top, 'log');
  });
  afterEach(() => rmSync(top, { recursive: true, force: true }));

  const selfUpdate = (cliFile: string, env: Record<string, string> = {}) =>
    runIn(
      top,
      ['self-update'],
      { PATH: bin, HOME: top, ...env },
      '',
      undefined,
      {
        cliFile,
      },
    );

  it('runs Claude Code’s plugin commands from a plugin, or prints them without claude on the PATH', async () => {
    const plugin = join(
      top,
      '.claude/plugins/cache/syncrea/changebook/0.3.0/bin/changebook',
    );
    const printed = await selfUpdate(plugin);
    expect(printed.code).toBe(0);
    expect(printed.stdout).toContain('claude plugin update changebook@syncrea');
    writeProgram(bin, 'claude', `echo "$@" >> ${log}`);
    const updated = await selfUpdate(plugin);
    expect(updated.code, updated.stderr).toBe(0);
    expect(readFileSync(log, 'utf8')).toBe(
      'plugin marketplace update syncrea\nplugin update changebook@syncrea\n',
    );
  });

  it('runs npm i -g from a global npm install and reports the new version', async () => {
    const root = join(top, 'npm-root');
    const installed = join(root, '@syncrea/changebook');
    mkdirSync(join(installed, 'dist/bin'), { recursive: true });
    writeFileSync(join(installed, 'package.json'), '{"version":"9.9.9"}');
    writeProgram(
      bin,
      'npm',
      `if [ "$1" = root ]; then echo ${root}; else echo "$@" >> ${log}; fi`,
    );
    const updated = await selfUpdate(join(installed, 'dist/bin/changebook'));
    expect(updated.code, updated.stderr).toBe(0);
    expect(readFileSync(log, 'utf8')).toBe('i -g @syncrea/changebook@latest\n');
    expect(updated.stdout).toContain('9.9.9');
  });

  it('says how npx gets the newest, and prints every way when it cannot tell', async () => {
    const npx = await selfUpdate(
      join(
        top,
        '.npm/_npx/1a2b/node_modules/@syncrea/changebook/dist/bin/changebook',
      ),
    );
    expect(npx.stdout).toContain('npx -y @syncrea/changebook@latest');
    const unknown = await selfUpdate(join(top, 'elsewhere/changebook'));
    expect(unknown.code).toBe(0);
    for (const line of [
      'npm i -g @syncrea/changebook@latest',
      'npx -y @syncrea/changebook@latest',
      'claude plugin update changebook@changebook',
      'npx skills update',
    ])
      expect(unknown.stdout).toContain(line);
  });
});
