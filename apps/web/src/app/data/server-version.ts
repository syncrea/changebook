import { inject, Injectable, signal } from '@angular/core';
import { apiPaths, metaAnswerSchema } from '@changebook/format/contract';

import { ApiClient } from './request';

/**
 * The version of the changebook serving this web (`GET /api/meta`, public), asked once when first wanted: the app
 * bar shows it and opens the changelog from it. Null until it is known, and when the server does not answer.
 */
@Injectable({ providedIn: 'root' })
export class ServerVersion {
  readonly #version = signal<string | null>(null);
  readonly version = this.#version.asReadonly();

  constructor() {
    void inject(ApiClient)
      .get(apiPaths.meta, metaAnswerSchema)
      .then((answer) => {
        if (answer.ok) this.#version.set(answer.value.serverVersion);
      });
  }
}
