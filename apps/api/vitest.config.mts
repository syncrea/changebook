import { specs } from '../../tools/vitest.mjs';

/** The specs that must hold within the image's heap (lean-version-index D9): run in a worker of that heap. */
const HEAP_SPECS = 'src/**/*.heap.spec.ts';

export default specs(import.meta.dirname, 'api', {
  testTimeout: 20_000,
  hookTimeout: 30_000,
  // Each project names its own specs (arrays of a project add to the root's).
  include: [],
  projects: [
    {
      extends: true,
      test: {
        name: 'api',
        include: ['src/**/*.spec.ts'],
        exclude: [HEAP_SPECS],
      },
    },
    {
      extends: true,
      test: {
        name: 'api-heap',
        include: [HEAP_SPECS],
        // The heap of the container image (apps/image/Dockerfile: NODE_OPTIONS).
        execArgv: ['--max-old-space-size=336', '--max-semi-space-size=16'],
        testTimeout: 300_000,
      },
    },
  ],
});
