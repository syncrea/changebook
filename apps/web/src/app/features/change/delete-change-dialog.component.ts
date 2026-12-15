import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';

import { ButtonDirective } from '../../shared/button.directive';
import { DialogFrameComponent } from '../../shared/dialog-frame.component';
import { FieldDirective } from '../../shared/field.directive';

/** What the delete dialog names. */
export interface DeleteChangeData {
  readonly id: string;
  readonly title: string;
  readonly versions: number;
  readonly openThreads: number;
}

/** "2 versions and 1 open thread". */
export const deleteSummary = (
  versions: number,
  openThreads: number,
): string => {
  const v = versions === 1 ? '1 version' : `${versions} versions`;
  if (openThreads === 0) return v;
  return `${v} and ${openThreads === 1 ? '1 open thread' : `${openThreads} open threads`}`;
};

/**
 * Deleting a change (add-web D13): names the change, its versions and open threads, says it cannot be undone from
 * the web, and enables Delete only once the change's id is typed. Closes with `true` to delete; Esc or Cancel
 * close it with nothing done.
 */
@Component({
  selector: 'app-delete-change-dialog',
  imports: [
    ButtonDirective,
    DialogFrameComponent,
    FieldDirective,
    FormField,
    FormRoot,
  ],
  template: `
    <app-dialog-frame title="Delete this change?">
      <form [formRoot]="confirmForm">
        <p class="m-0 text-ui text-charcoal">
          <strong class="font-semibold text-ink">{{ data.title }}</strong> goes
          with {{ summary() }}. This cannot be undone from the web.
        </p>
        <label
          for="delete-confirm"
          class="mt-4 mb-1.5 block text-label font-medium text-graphite"
        >
          Type
          <code
            class="rounded-small bg-inset px-1.25 py-px text-address text-ink"
            >{{ data.id }}</code
          >
          to confirm
        </label>
        <input
          id="delete-confirm"
          appField
          class="w-full font-mono"
          autocomplete="off"
          spellcheck="false"
          [formField]="confirmForm.id"
        />
        <div class="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" appButton (click)="ref.close(false)">
            Cancel
          </button>
          <button
            type="submit"
            appButton
            variant="danger"
            [disabled]="!matches()"
          >
            Delete change
          </button>
        </div>
      </form>
    </app-dialog-frame>
  `,
})
export class DeleteChangeDialogComponent {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  readonly data = inject<DeleteChangeData>(DIALOG_DATA);

  readonly typed = signal({ id: '' });
  readonly confirmForm = form(this.typed, () => undefined, {
    submission: {
      action: async () => {
        if (this.matches()) this.ref.close(true);
        return undefined;
      },
    },
  });

  readonly matches = computed(() => this.typed().id.trim() === this.data.id);
  readonly summary = computed(() =>
    deleteSummary(this.data.versions, this.data.openThreads),
  );
}
