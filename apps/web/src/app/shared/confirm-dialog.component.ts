import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';

import { ButtonDirective } from './button.directive';
import { DialogFrameComponent } from './dialog-frame.component';

/** What a confirmation asks. */
export interface ConfirmData {
  readonly title: string;
  readonly text: string;
  /** The confirming button's word: the action ("Log out"), never "OK". */
  readonly confirm: string;
  readonly danger?: boolean;
}

/** A yes-or-no question before an action that loses something; closes with `true` on confirm. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [ButtonDirective, DialogFrameComponent],
  template: `
    <app-dialog-frame [title]="data.title">
      <p class="m-0 text-ui text-charcoal">{{ data.text }}</p>
      <div dialogActions class="contents">
        <button type="button" appButton (click)="ref.close(false)">
          Cancel
        </button>
        <button
          type="button"
          appButton
          [variant]="data.danger ? 'danger' : 'primary'"
          (click)="ref.close(true)"
        >
          {{ data.confirm }}
        </button>
      </div>
    </app-dialog-frame>
  `,
})
export class ConfirmDialogComponent {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  readonly data = inject<ConfirmData>(DIALOG_DATA);
}
