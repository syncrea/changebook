import { Component, computed, input } from '@angular/core';

import { IconComponent } from './icon.component';

/** Initials of a name: "Owner" → "O", "Mara Lind" → "ML". */
export const initialsOf = (name: string): string =>
  name
    .split(/[\s@._-]+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

/**
 * Who wrote something: a person's initials on the person fill, an agent's bot on ink. Decorative; the name is
 * written beside it.
 */
@Component({
  selector: 'app-avatar',
  imports: [IconComponent],
  host: {
    class:
      'inline-grid shrink-0 place-items-center rounded-full text-key font-semibold',
    '[class]':
      'kind() === "agent" ? "bg-ink text-paper" : "bg-person text-ink"',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    'aria-hidden': 'true',
  },
  template: `
    @if (kind() === 'agent') {
      <app-icon
        name="agent"
        [style.width.px]="size() * 0.6"
        [style.height.px]="size() * 0.6"
      />
    } @else {
      {{ initials() }}
    }
  `,
})
export class AvatarComponent {
  readonly name = input.required<string>();
  readonly kind = input<'person' | 'agent'>('person');
  readonly size = input(26);

  readonly initials = computed(() => initialsOf(this.name()));
}
