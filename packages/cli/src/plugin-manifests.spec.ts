import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');

const json = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as Record<string, unknown>;

/** The fields both plugin manifests carry, which must not drift apart. */
const SHARED = [
  'name',
  'version',
  'description',
  'author',
  'license',
  'repository',
  'keywords',
] as const;

/** The top-level fields Agent Plugins 1.0 allows (its manifest is closed). */
const AGENT_PLUGINS_FIELDS = [
  '$schema',
  'name',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'license',
  'keywords',
  'extensions',
];

describe('the plugin manifests (add-agent-portability D5)', () => {
  const claude = json('plugin/.claude-plugin/plugin.json');
  const portable = json('plugin/plugin.json');

  it('agree on every shared field', () => {
    for (const field of SHARED)
      expect(
        portable[field],
        `plugin/plugin.json and plugin/.claude-plugin/plugin.json differ in "${field}"`,
      ).toEqual(claude[field]);
    expect(claude['license']).toBe('Apache-2.0');
  });

  it('keep the Agent Plugins 1.0 rules', () => {
    expect(portable['$schema']).toBe(
      'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    );
    expect(portable['name']).toMatch(/^[a-z0-9](?:[a-z0-9.-]{0,62}[a-z0-9])?$/);
    expect(
      Object.keys(portable).filter(
        (key) => !AGENT_PLUGINS_FIELDS.includes(key),
      ),
    ).toEqual([]);
    expect(typeof portable['repository']).toBe('string');
  });

  it('are listed by the repository’s marketplace from ./plugin', () => {
    const marketplace = json('.claude-plugin/marketplace.json');
    expect(marketplace['name']).toBe('changebook');
    expect(marketplace['plugins']).toEqual([
      expect.objectContaining({ name: claude['name'], source: './plugin' }),
    ]);
  });
});
