import { Component, computed, input } from '@angular/core';
import type { Phase } from '@changebook/format';
import type { BundleStatus } from '@changebook/format/contract';

import { STATUS_CLASSES, statusLabel } from './status';

/**
 * A change's status as a 24 px pill (DESIGN.md "Status Chips"): a dot in the status colour and its word, for all
 * six statuses (draft grey, in review blue, changes requested amber, approved green, merged violet, closed a grey
 * outline). With the phase of a plan, approved and changes requested read "Plan approved" and "Plan · changes
 * requested" (add-plan-phase D2).
 */
@Component({
  selector: 'app-status-chip',
  host: {
    class:
      'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill pr-2.25 pl-2 text-label font-strong whitespace-nowrap',
    '[class]': 'classes()',
  },
  template: `<span
      class="size-1.75 rounded-full bg-current"
      aria-hidden="true"
    ></span
    >{{ label() }}`,
})
export class StatusChipComponent {
  readonly status = input.required<BundleStatus>();
  /** The phase of the change's latest version; a build reads as before. */
  readonly phase = input<Phase>('build');

  readonly label = computed(() => statusLabel(this.status(), this.phase()));
  readonly classes = computed(() => STATUS_CLASSES[this.status()]);
}
