import { join, relative } from 'node:path';

import { defineConfig } from 'vitest/config';

const ROOT = join(import.meta.dirname, '..');

/**
 * The Vitest configuration of a project whose specs run in Node: `export default specs(import.meta.dirname, 'format')`.
 *
 * @param {string} dir the project's folder
 * @param {string} name the project's name in Nx
 * @param {import('vitest/config').ViteUserConfig['test']} test what differs, e.g. a longer `testTimeout`
 */
export const specs = (dir, name, test = {}) =>
  defineConfig({
    root: dir,
    cacheDir: join(ROOT, 'node_modules/.vite', relative(ROOT, dir)),
    test: {
      name,
      watch: false,
      globals: true,
      environment: 'node',
      include: ['src/**/*.spec.ts'],
      reporters: ['default'],
      ...test,
    },
  });
