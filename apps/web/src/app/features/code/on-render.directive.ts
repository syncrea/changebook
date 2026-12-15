import { afterNextRender, Directive, output } from '@angular/core';

/**
 * Tells once that the place it sits in has rendered, after that render: an `@defer` block's content saying it
 * came near the screen (lean-version-index D6).
 *
 * ```html
 * <ng-container appOnRender (appOnRender)="needed.emit()" />
 * ```
 */
@Directive({ selector: '[appOnRender]' })
export class OnRenderDirective {
  readonly appOnRender = output();

  constructor() {
    afterNextRender(() => this.appOnRender.emit());
  }
}
