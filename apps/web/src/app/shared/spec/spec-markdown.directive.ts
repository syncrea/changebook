import {
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
  Renderer2,
} from '@angular/core';

import type { PaneContentOutputs } from '../pane/pane-content';
import { markNormative } from './normative';
import { renderMarkdown, type MarkdownOptions } from '../render-markdown';

/**
 * Shows bundle Markdown through the sanitizing pipeline (`renderMarkdown`, add-web D8) and turns clicks on its
 * reference chips into `openReference` (Ctrl/Cmd-click passes the event on, so the page opens the tab). The chip
 * whose target is open in the pane shows open (`aria-expanded`, the highlighter), and so does the open list item or
 * table row itself.
 *
 * The one place of the spec view that writes `innerHTML`, always with the output of the shared `renderMarkdown`.
 *
 * ```html
 * <div [appSpecMarkdown]="text" [options]="options" [openRef]="refs.ref()" (openReference)="…"></div>
 * ```
 */
@Directive({
  selector: '[appSpecMarkdown]',
  host: { '(click)': 'onClick($event)' },
})
export class SpecMarkdownDirective {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly #renderer = inject(Renderer2);

  /** The Markdown. */
  readonly text = input.required<string>({ alias: 'appSpecMarkdown' });
  readonly options = input.required<MarkdownOptions>();
  /** The reference open in the context pane, if any. */
  readonly openRef = input<string | null>(null);
  /** Requirement text: SHALL, MUST and SHOULD in strong ink. */
  readonly normative = input(false);

  readonly openReference = output<PaneContentOutputs['openReference']>();

  constructor() {
    effect(() => {
      this.#renderer.setProperty(
        this.#host.nativeElement,
        'innerHTML',
        renderMarkdown(this.text(), this.options()),
      );
      if (this.normative()) markNormative(this.#host.nativeElement);
      this.#markOpen(this.openRef());
    });
  }

  #markOpen(open: string | null): void {
    for (const chip of Array.from(
      this.#host.nativeElement.querySelectorAll('a[data-ref]'),
    ))
      chip.setAttribute(
        'aria-expanded',
        String(chip.getAttribute('data-ref') === open),
      );
    for (const part of Array.from(
      this.#host.nativeElement.querySelectorAll(
        'tr[data-cb-target], li[data-cb-target]',
      ),
    ))
      part.classList.toggle(
        'cb-active',
        part.getAttribute('data-cb-target') === open,
      );
  }

  onClick(event: MouseEvent): void {
    if (event.altKey) return;
    const target = event.target;
    const chip =
      target instanceof Element ? target.closest('a[data-ref]') : null;
    if (chip === null) return;
    event.preventDefault();
    const ref = chip.getAttribute('data-ref');
    if (ref !== null) this.openReference.emit({ ref, event });
  }
}
