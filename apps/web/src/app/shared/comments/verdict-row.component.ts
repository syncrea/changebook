import { Component, computed, inject } from '@angular/core';
import { phaseOf } from '@changebook/format';

import { VersionStore } from '../../data/version.store';
import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import { injectReviewFlow } from './review-flow';

/**
 * The verdict buttons at the end of the walkthrough (add-web D9): each opens "Review and send" with its verdict
 * picked, so the drafts and an overall comment go along. Must live below the change page.
 */
@Component({
  selector: 'app-verdict-row',
  imports: [ButtonDirective, IconComponent],
  host: { class: 'flex flex-wrap gap-2' },
  template: `
    <button
      type="button"
      appButton
      variant="changes"
      (click)="review('request-changes')"
    >
      Request changes
    </button>
    <button type="button" appButton (click)="review('comment')">
      Comment only
    </button>
    <button
      type="button"
      appButton
      variant="primary"
      (click)="review('approve')"
    >
      <app-icon name="check" />{{ approveLabel() }}
    </button>
  `,
})
export class VerdictRowComponent {
  readonly review = injectReviewFlow();
  readonly #version = inject(VersionStore);
  /** "Approve v2", or "Approve plan" on a plan (add-plan-phase D2). */
  readonly approveLabel = computed(() => {
    const bundle = this.#version.bundle();
    if (bundle === null) return 'Approve';
    return phaseOf(bundle) === 'plan'
      ? 'Approve plan'
      : `Approve v${bundle.version}`;
  });
}
