import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { IconComponent } from '../../shared/icon.component';

/** On an older version (D10): "This is v1. v3 is the latest. Go to v3 · What changed". */
@Component({
  selector: 'app-older-version-notice',
  imports: [IconComponent, RouterLink],
  host: {
    class:
      'grid grid-cols-[auto_1fr_auto] items-center gap-x-2.5 gap-y-1 rounded-card border border-hairline bg-paper px-3.5 py-2.5 text-note text-graphite max-phone:items-start',
    role: 'status',
  },
  template: `
    <app-icon name="info" class="size-3.5 text-mist max-phone:mt-0.75" />
    <span class="min-w-0">
      This is <b class="font-mono font-semibold text-ink">v{{ version() }}</b
      >. <b class="font-mono font-semibold text-ink">v{{ latest() }}</b> is the
      latest.
    </span>
    <span
      class="flex items-center gap-2 whitespace-nowrap max-phone:col-start-2 max-phone:col-end-4"
    >
      <a
        [routerLink]="['/c', bundleId(), 'v', latest()]"
        queryParamsHandling="merge"
        class="font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink"
        >Go to v{{ latest() }}</a
      >
      <span class="text-mist" aria-hidden="true">·</span>
      <a
        [routerLink]="['/c', bundleId(), 'compare', version(), latest()]"
        class="font-medium text-ink underline decoration-edge underline-offset-3 hover:decoration-ink"
        >What changed</a
      >
    </span>
  `,
})
export class OlderVersionNoticeComponent {
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly latest = input.required<number>();
}
