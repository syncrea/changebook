import type { ComponentType } from '@angular/cdk/portal';
import { Dialog, type DialogRef } from '@angular/cdk/dialog';

/**
 * Opens a dialog the app's way (CDK dialog): centred over a scrim, focus trapped and given back, Esc and a click
 * on the scrim close it. The component uses `DialogFrameComponent` for its frame, reads its data with
 * `inject(DIALOG_DATA)` and answers with `inject(DialogRef).close(result)`.
 */
export const openDialog = <R, D, C>(
  dialog: Dialog,
  component: ComponentType<C>,
  data: D,
): DialogRef<R, C> =>
  dialog.open<R, D, C>(component, {
    data,
    backdropClass: ['bg-scrim'],
    maxWidth: 'calc(100vw - 24px)',
    autoFocus: 'first-tabbable',
    restoreFocus: true,
  });
