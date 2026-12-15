import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, computed, inject, type Injector } from '@angular/core';

import { ButtonDirective } from './button.directive';
import { openDialog } from './dialog';
import { DialogFrameComponent } from './dialog-frame.component';
import { KeyDirective } from './key.directive';
import type { Shortcut } from './shortcuts';

/** The shortcuts by group, each key once (its first label). */
export const keyGroups = (
  shortcuts: readonly Shortcut[],
): readonly {
  readonly group: string;
  readonly keys: readonly { readonly key: string; readonly label: string }[];
}[] => {
  const groups = new Map<string, Map<string, string>>();
  for (const shortcut of shortcuts) {
    const keys = groups.get(shortcut.group) ?? new Map<string, string>();
    if (!keys.has(shortcut.key)) keys.set(shortcut.key, shortcut.label);
    groups.set(shortcut.group, keys);
  }
  return [...groups].map(([group, keys]) => ({
    group,
    keys: [...keys].map(([key, label]) => ({
      key: key === 'Escape' ? 'Esc' : key,
      label,
    })),
  }));
};

/** The list of keys (`?`), from the shortcuts registered right now. */
@Component({
  selector: 'app-keys-dialog',
  imports: [ButtonDirective, DialogFrameComponent, KeyDirective],
  template: `
    <app-dialog-frame title="Keyboard shortcuts" [width]="420">
      <p class="m-0 mb-4 text-note text-mist">
        Keys work everywhere but in text fields.
      </p>
      @for (group of groups(); track group.group) {
        <h3
          class="m-0 mt-4 mb-1.5 text-caption font-strong text-mist first-of-type:mt-0"
        >
          {{ group.group }}
        </h3>
        <dl class="m-0 grid grid-cols-[56px_1fr] gap-x-3 gap-y-1.5">
          @for (entry of group.keys; track entry.key) {
            <dt>
              <kbd appKey>{{ entry.key }}</kbd>
            </dt>
            <dd class="m-0 text-ui text-charcoal">{{ entry.label }}</dd>
          }
        </dl>
      }
      <div dialogActions class="contents">
        <button type="button" appButton (click)="ref.close()">Close</button>
      </div>
    </app-dialog-frame>
  `,
})
export class KeysDialogComponent {
  readonly ref = inject(DialogRef);
  readonly #shortcuts = inject<readonly Shortcut[]>(DIALOG_DATA);

  readonly groups = computed(() => keyGroups(this.#shortcuts));
}

/**
 * Opens the list of keys over the page, unless it is open already. The root loads this file when `?` is pressed
 * first, so the dialog (and the CDK) stay out of the first page's bundle.
 */
export const openKeysDialog = (
  injector: Injector,
  shortcuts: readonly Shortcut[],
): void => {
  const dialog = injector.get(Dialog);
  if (
    dialog.openDialogs.some(
      (d) => d.componentInstance instanceof KeysDialogComponent,
    )
  )
    return;
  openDialog<void, readonly Shortcut[], KeysDialogComponent>(
    dialog,
    KeysDialogComponent,
    shortcuts,
  );
};
