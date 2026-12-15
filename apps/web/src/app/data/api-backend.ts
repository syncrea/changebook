import type { EnvironmentProviders, Provider } from '@angular/core';

/**
 * What the app talks to: the real API (no providers: `fetch` and `EventSource`). The `mock` build configuration
 * replaces this file with `mock/api-backend.mock.ts` (`npx nx serve web -c mock`).
 */
export const provideApiBackend = (): (Provider | EnvironmentProviders)[] => [];
