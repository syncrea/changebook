import type { TestUserConfig, ViteUserConfig } from 'vitest/config';

export declare const specs: (
  dir: string,
  name: string,
  test?: TestUserConfig,
) => ViteUserConfig;
