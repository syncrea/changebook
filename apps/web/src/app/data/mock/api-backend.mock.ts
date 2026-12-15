import {
  inject,
  provideAppInitializer,
  type Provider,
  type EnvironmentProviders,
} from '@angular/core';

import { MOCK_SERVER, provideMockApi } from './mock-api';

/**
 * The `mock` build configuration's backend: the mock API with the example bundles (passphrase `changebook`). The
 * mock server is on `window.changebookMock` for trying live updates from the console:
 * `changebookMock.publishAgain('hello-name')`, `changebookMock.reconnect()`, `changebookMock.emit({...})`.
 */
export const provideApiBackend = (): (Provider | EnvironmentProviders)[] => [
  ...provideMockApi({ latency: 120 }),
  provideAppInitializer(() => {
    (globalThis as Record<string, unknown>)['changebookMock'] =
      inject(MOCK_SERVER);
  }),
];
