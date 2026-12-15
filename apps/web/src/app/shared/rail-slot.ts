import { Injectable, signal } from '@angular/core';
import type { Portal } from '@angular/cdk/portal';

/**
 * The step rail's column of the change view (add-web D3): the change page draws the 52 px column, a tab fills it.
 * The walkthrough tab attaches its rail (`attach(new TemplatePortal(…))`) and detaches it when it goes; other tabs
 * leave it empty. Provided by the change page's route.
 */
@Injectable()
export class RailSlot {
  readonly #content = signal<Portal<unknown> | null>(null);

  /** What the rail column shows, or null. */
  readonly content = this.#content.asReadonly();

  attach(portal: Portal<unknown>): void {
    this.#content.set(portal);
  }

  detach(portal: Portal<unknown>): void {
    if (this.#content() === portal) this.#content.set(null);
  }
}
