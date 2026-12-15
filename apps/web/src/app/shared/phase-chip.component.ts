import { Component, computed, input } from '@angular/core';
import type { Phase } from '@changebook/format';

import { IconComponent } from './icon.component';
import { PHASE_LABELS } from './status';

/**
 * What a change is by its latest version (add-plan-phase D2, DESIGN.md "Status Chips"): "Plan" with a drafting
 * compass, or "Change" with a diff. A 24 px pill like the status chip but without a colour of its own (a paper
 * fill in an Edge ring, Graphite text): the phase is what is reviewed, the status chip beside it says how the
 * review stands.
 */
@Component({
  selector: 'app-phase-chip',
  imports: [IconComponent],
  host: {
    class:
      'inline-flex h-6 shrink-0 items-center gap-1.25 rounded-pill bg-paper pr-2.25 pl-2 text-label font-strong whitespace-nowrap text-graphite ring-1 ring-edge ring-inset',
  },
  template: `<app-icon [name]="icon()" class="size-3.5" />{{ label() }}`,
})
export class PhaseChipComponent {
  readonly phase = input.required<Phase>();

  readonly label = computed(() => PHASE_LABELS[this.phase()]);
  readonly icon = computed(() => (this.phase() === 'plan' ? 'plan' : 'diff'));
}
