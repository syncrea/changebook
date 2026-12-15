import { Directive, effect, ElementRef, inject, input } from '@angular/core';

import type { CodeLine } from './highlight';

/**
 * Writes one line of code into its element: the coloured runs of highlight.js as `<span>`s with token classes,
 * or the plain text while colours load or when the file has none. Built with text nodes, never HTML, so code from
 * a bundle cannot become markup (add-web D8); and one directive instead of a binding per run keeps a 2 000-line
 * diff cheap.
 *
 * ```html
 * <span [appCodeLine]="row.tokens" [text]="row.text"></span>
 * ```
 */
@Directive({ selector: '[appCodeLine]' })
export class CodeLineDirective {
  readonly tokens = input.required<CodeLine | undefined>({
    alias: 'appCodeLine',
  });
  readonly text = input.required<string>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect(() => {
      const tokens = this.tokens();
      const text = this.text();
      if (tokens === undefined || tokens.map((t) => t[0]).join('') !== text) {
        element.textContent = text;
        return;
      }
      const document = element.ownerDocument;
      const nodes = tokens.map(([run, classes]) => {
        if (classes === '') return document.createTextNode(run);
        const span = document.createElement('span');
        span.className = classes;
        span.textContent = run;
        return span;
      });
      element.replaceChildren(...nodes);
    });
  }
}
