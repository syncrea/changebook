import { Component, computed, input } from '@angular/core';
import { resolveReference, type BundleIndex } from '@changebook/format';

/**
 * A target's plain text (its label and the text a comment would snapshot), in mono: what the pane content
 * placeholders show until their builders replace them. Remove it once no placeholder uses it.
 */
@Component({
  selector: 'app-target-text',
  host: { class: 'block px-4 py-3' },
  template: `
    @if (target(); as t) {
      <p class="m-0 mb-2 text-label text-mist">{{ t.label }}</p>
      <pre
        class="m-0 rounded-card border border-hairline bg-wash p-3 text-code whitespace-pre-wrap text-ink"
        >{{ t.text }}</pre
      >
    } @else {
      <p class="m-0 text-note text-mist">
        This reference does not resolve in this version.
      </p>
    }
  `,
})
export class TargetTextComponent {
  readonly index = input.required<BundleIndex>();
  readonly reference = input.required<string>();

  readonly target = computed(() => {
    const resolved = resolveReference(this.index(), this.reference());
    return resolved.ok ? resolved.value : null;
  });
}
