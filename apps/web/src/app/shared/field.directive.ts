import { Directive } from '@angular/core';

/**
 * A text field (`<input appField>`, `<textarea appField>`): paper with an edge border, 34 px high, a pencil-free
 * ink focus ring. Bind it with Signal Forms' `[formField]`.
 */
@Directive({
  selector: 'input[appField], textarea[appField], select[appField]',
  host: {
    class:
      'h-8.5 rounded-control border border-edge bg-paper px-2.5 text-ui text-ink transition-[border-color] duration-(--app-press) ease-app hover:border-crease focus-visible:border-ink focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-ink aria-invalid:border-del-text',
  },
})
export class FieldDirective {}
