import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';

/**
 * Comment mode, on or off (add-web D9): the sticky bar's Comment toggle, the key `c`, Esc and the banner's "Done"
 * switch it; the change page marks its work area `data-commenting` while it is on (graph paper, pencil cursor).
 * The comment-mode builder adds what happens while it is on (targets, picking, the composer, the banner).
 * Provided by the change page.
 */
export const CommentModeStore = signalStore(
  withState({ on: false }),
  withMethods((store) => ({
    toggle(): void {
      patchState(store, { on: !store.on() });
    },
    set(on: boolean): void {
      patchState(store, { on });
    },
  })),
);
