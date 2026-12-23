import type { DestroyRef } from '@angular/core';

import type { TargetPicker } from './target-picker';

/** What the comment layer does when the page moves or changes. */
export interface PageEventsHost {
  readonly document: Document;
  readonly picker: TargetPicker;
  /** Something scrolled: what floats beside a place follows. */
  readonly scrolled: () => void;
  /** The window has another size, or elements came or went: pins and docks follow. */
  readonly changed: () => void;
  /** A phone's keyboard opened or closed. */
  readonly keyboard: () => void;
  /** The layer itself is changing the page: that is no change to follow. */
  readonly syncing: () => boolean;
}

/**
 * Listens to the document for the comment layer until `destroyRef` is destroyed: pointers, keys and selections for
 * the picker, scrolling, the window's size, and elements that come and go as tabs, the pane and diffs render. Answers
 * the observer of these, or null where there is none.
 */
export const listenToPage = (
  host: PageEventsHost,
  destroyRef: DestroyRef,
): MutationObserver | null => {
  const { document, picker } = host;
  const listen = <K extends keyof DocumentEventMap>(
    type: K,
    handler: (event: DocumentEventMap[K]) => void,
    capture = false,
  ): void => {
    document.addEventListener(type, handler, capture);
    destroyRef.onDestroy(() =>
      document.removeEventListener(type, handler, capture),
    );
  };
  listen('pointerover', (e) => picker.over(e));
  listen('focusin', (e) => picker.focus(e));
  listen('pointerdown', (e) => picker.down(e), true);
  listen('pointermove', (e) => picker.move(e));
  listen('pointerup', (e) => picker.up(e));
  listen('pointercancel', () => picker.cancel());
  listen('mouseup', (e) => picker.selected(e));
  listen('click', (e) => picker.click(e), true);
  listen('keydown', (e) => picker.key(e));
  listen('scroll', () => host.scrolled(), true);

  const view = document.defaultView;
  const visible = view?.visualViewport;
  view?.addEventListener('resize', host.changed);
  visible?.addEventListener('resize', host.keyboard);
  destroyRef.onDestroy(() => {
    view?.removeEventListener('resize', host.changed);
    visible?.removeEventListener('resize', host.keyboard);
  });

  if (typeof MutationObserver === 'undefined') return null;
  let queued = false;
  const observer = new MutationObserver(() => {
    if (host.syncing() || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      host.changed();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  destroyRef.onDestroy(() => observer.disconnect());
  return observer;
};
