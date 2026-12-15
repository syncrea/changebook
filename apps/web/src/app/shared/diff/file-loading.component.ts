import { Component, input } from '@angular/core';

import type { FileLoad } from '../../data/file-parts.store';

/**
 * The line a view shows while a file's diff or content is on its way (lean-version-index D7), or when it could not
 * be loaded.
 */
@Component({
  selector: 'app-file-loading',
  host: { class: 'block' },
  template: `
    @if (state() === 'failed') {
      <p class="m-0 px-4 py-3 text-note text-del-text" role="alert">
        The {{ what() }} could not be loaded. Open it again to retry.
      </p>
    } @else {
      <p class="m-0 px-4 py-3 text-note text-mist" role="status">
        Loading the {{ what() }}…
      </p>
    }
  `,
})
export class FileLoadingComponent {
  readonly state = input.required<FileLoad>();
  /** What is loading: `diff` or `file`. */
  readonly what = input<'diff' | 'file'>('diff');
}
