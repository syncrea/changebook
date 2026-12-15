import { specs } from '../../tools/vitest.mjs';

// The CLI's specs run the command against a real server in child processes and load Mermaid's parser cold; a shared
// CI runner needs more than Vitest's 5 s for the first of them.
export default specs(import.meta.dirname, 'cli', { testTimeout: 20_000 });
