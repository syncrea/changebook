import { Component, input } from '@angular/core';

import type { TargetLabel } from './target-picker';

/** The name at the top left of the place under the pointer or focus in comment mode. */
@Component({
  selector: 'app-target-label',
  host: { class: 'contents', 'aria-hidden': 'true' },
  template: `
    <div
      class="pointer-events-none fixed z-50 -translate-y-full rounded-small rounded-bl-none bg-pencil px-1.75 py-1 text-tag leading-none font-strong whitespace-nowrap text-paper"
      [style.left.px]="label().x"
      [style.top.px]="label().y"
    >
      {{ label().text }}
    </div>
  `,
})
export class TargetLabelComponent {
  readonly label = input.required<TargetLabel>();
}
