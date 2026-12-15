import { Injectable, signal } from '@angular/core';

/** A short notice at the bottom of the page, with an optional action ("Go to v4"). */
export interface Toast {
  readonly id: number;
  readonly text: string;
  readonly actions: readonly ToastAction[];
}

/** A button of a toast; running it closes the toast. */
export interface ToastAction {
  readonly label: string;
  readonly run: () => void;
}

const SHOWN_MS = 6000;

/**
 * The toasts (add-web 1.3): "Change deleted", "v4 by claude@box · What changed · Go to v4". A toast with actions
 * stays until it is used or closed; one without goes after six seconds. The root shows them
 * (`ToastStackComponent`).
 */
@Injectable({ providedIn: 'root' })
export class Toasts {
  readonly #toasts = signal<readonly Toast[]>([]);
  #next = 1;

  readonly toasts = this.#toasts.asReadonly();

  /** Shows a toast and returns its id. */
  show(text: string, actions: readonly ToastAction[] = []): number {
    const id = this.#next++;
    this.#toasts.update((all) => [...all, { id, text, actions }]);
    if (actions.length === 0) setTimeout(() => this.dismiss(id), SHOWN_MS);
    return id;
  }

  dismiss(id: number): void {
    this.#toasts.update((all) => all.filter((toast) => toast.id !== id));
  }
}
