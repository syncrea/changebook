import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

/** A key and what it does (add-web D12). */
export interface Shortcut {
  /** `KeyboardEvent.key`: `c`, `j`, `?`, `1`, `Escape`. */
  readonly key: string;
  /** What it does, for the list of keys ("Comment mode on or off"). */
  readonly label: string;
  /** The group it is listed under ("Change", "Walkthrough", "Comments"). */
  readonly group: string;
  /**
   * Who goes first when several handle one key: higher first. `Escape` closes, in this order, the composer (40),
   * a popover (30), the pane (20), comment mode (10).
   */
  readonly priority?: number;
  /** Runs the action; `false` passes the key on to the next shortcut of the same key. */
  readonly run: (event: KeyboardEvent) => boolean | void;
}

/** Whether a key went to a text field (keys are ignored there, D12). */
export const isTyping = (target: EventTarget | null): boolean => {
  if (target === null || typeof (target as Element).closest !== 'function')
    return false;
  const element = target as HTMLElement;
  return (
    element.isContentEditable ||
    element.closest('input, textarea, select, [contenteditable="true"]') !==
      null
  );
};

/** The key of a press, or null when a modifier other than Shift is held (those belong to the browser). */
export const keyOf = (event: KeyboardEvent): string | null =>
  event.ctrlKey || event.metaKey || event.altKey ? null : event.key;

/** The shortcuts that handle `key`, first to try first. */
export const handlersOf = (
  shortcuts: readonly Shortcut[],
  key: string,
): readonly Shortcut[] =>
  shortcuts
    .filter((shortcut) => shortcut.key === key)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

/**
 * The keyboard shortcuts of the app (add-web D12): a part registers its keys while it lives, the registry listens
 * once on the document, ignores keys typed into fields, and runs the first handler that takes the key. The list
 * of keys (`?`) reads {@link ShortcutRegistry.shortcuts}.
 *
 * Keys the shell registers: `?` (the list), `c` (comment mode), `v` (versions), `1`–`4` (tabs), `Escape` (the pane
 * at 20, comment mode at 10). The walkthrough registers `j`/`k` (and Changes for files), comments `n`/`p` and their
 * `Escape`s.
 */
@Injectable({ providedIn: 'root' })
export class ShortcutRegistry {
  readonly #shortcuts = signal<readonly Shortcut[]>([]);

  /** Every registered shortcut, for the list of keys. */
  readonly shortcuts = this.#shortcuts.asReadonly();

  readonly #helpAsked = signal(0);
  /** Counts the requests for the list of keys (`?`, the app bar's Keys button); the root opens the dialog. */
  readonly helpAsked = this.#helpAsked.asReadonly();

  /** Asks for the list of keys. */
  showHelp(): void {
    this.#helpAsked.update((n) => n + 1);
  }

  constructor() {
    const document = inject(DOCUMENT);
    const listener = (event: KeyboardEvent): void => this.handle(event);
    document.addEventListener('keydown', listener);
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('keydown', listener),
    );
  }

  /** Registers shortcuts until `destroyRef` (the caller's, by default) is destroyed. */
  register(
    shortcuts: readonly Shortcut[],
    destroyRef: DestroyRef = inject(DestroyRef),
  ): void {
    this.#shortcuts.update((all) => [...all, ...shortcuts]);
    destroyRef.onDestroy(() =>
      this.#shortcuts.update((all) =>
        all.filter((shortcut) => !shortcuts.includes(shortcut)),
      ),
    );
  }

  /** Runs the shortcut of a key press, if any; public for specs. */
  handle(event: KeyboardEvent): void {
    if (event.defaultPrevented || isTyping(event.target)) return;
    const key = keyOf(event);
    if (key === null) return;
    for (const shortcut of handlersOf(this.#shortcuts(), key)) {
      if (shortcut.run(event) !== false) {
        event.preventDefault();
        return;
      }
    }
  }
}
