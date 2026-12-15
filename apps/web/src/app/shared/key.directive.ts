import { computed, Directive, input } from '@angular/core';

/** Where a key sits: on a light surface, on the ink app bar, or on a pencil or ink fill (pressed button, banner). */
export type KeyTone = 'light' | 'bar' | 'on-fill';

const TONES: Readonly<Record<KeyTone, string>> = {
  light: 'border-edge bg-wash text-mist',
  bar: 'border-bar-key text-bar-text',
  'on-fill': 'border-paper/30 bg-paper/15 text-paper',
};

/**
 * A key, set in mono with a hairline box (`<kbd appKey>c</kbd>`): beside a button's label, in the guide line, in
 * the list of keys. Decorative next to a labelled control; give the control `aria-keyshortcuts`.
 */
@Directive({
  selector: 'kbd[appKey]',
  host: { '[class]': 'classes()' },
})
export class KeyDirective {
  readonly tone = input<KeyTone>('light');
  readonly classes = computed(
    () =>
      `inline-block min-w-4.5 rounded-key border px-1 text-center font-mono text-key font-normal ${TONES[this.tone()]}`,
  );
}
