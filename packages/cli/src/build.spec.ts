import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

import pkg from '../package.json' with { type: 'json' };
import { tempDir } from './testing/repo.spec-support.js';

const ROOT = join(import.meta.dirname, '../../..');
const BIN = join(ROOT, 'plugin/bin');

const json = <T>(path: string): T =>
  JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;

describe('the CLI shipped in the plugin (add-cli D1, add-plan-phase D8, add-public-release D2)', () => {
  it('is the committed files and notices a fresh build gives, with the plugin’s version', () => {
    const dir = tempDir();
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    execFileSync('node', [join(ROOT, 'packages/cli/scripts/bundle.mjs'), dir]);
    for (const file of ['changebook', 'changebook-mermaid.mjs'])
      expect(
        readFileSync(join(BIN, file)).equals(readFileSync(join(dir, file))),
        `plugin/bin/${file} is stale: run \`npx nx build cli\``,
      ).toBe(true);
    expect(
      readFileSync(join(ROOT, 'plugin/THIRD_PARTY_NOTICES.md'), 'utf8'),
      'plugin/THIRD_PARTY_NOTICES.md is stale: run `npx nx build cli`',
    ).toBe(readFileSync(join(dir, 'THIRD_PARTY_NOTICES.md'), 'utf8'));
    expect(statSync(join(BIN, 'changebook')).mode & 0o111).not.toBe(0);
    const plugin = json<{ version: string }>(
      'plugin/.claude-plugin/plugin.json',
    );
    expect(plugin.version).toBe(pkg.version);
    expect(
      execFileSync('node', [join(dir, 'changebook'), '--version'], {
        encoding: 'utf8',
      }),
    ).toBe(`${pkg.version}\n`);
  });

  it('parses diagrams with the Mermaid the web pins', () => {
    const web = json<{ dependencies: Record<string, string> }>(
      'apps/web/package.json',
    );
    const cli = json<{ devDependencies: Record<string, string> }>(
      'packages/cli/package.json',
    );
    const installed = json<{ version: string }>(
      'node_modules/mermaid/package.json',
    );
    expect(cli.devDependencies['mermaid']).toBe(web.dependencies['mermaid']);
    expect(installed.version).toBe(web.dependencies['mermaid']);
  });
});
