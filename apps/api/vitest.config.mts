import { specs } from '../../tools/vitest.mjs';

export default specs(import.meta.dirname, 'api', {
  testTimeout: 20_000,
  hookTimeout: 30_000,
});
