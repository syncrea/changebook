import { Directive, input } from '@angular/core';

/**
 * The look of a menu panel (`<div cdkMenu appMenu>`): paper, a hairline, 10 px corners, the pop shadow (it floats).
 * Width in px through `menuWidth` (auto by default). The CDK menu gives keyboard use and focus.
 */
@Directive({
  selector: '[appMenu]',
  host: {
    class:
      'block rounded-card border border-hairline bg-paper p-1.5 shadow-pop motion-safe:animate-pop',
    '[style.width.px]': 'menuWidth()',
  },
})
export class MenuDirective {
  readonly menuWidth = input<number | undefined>(undefined);
}

/** A row of a menu (`<button cdkMenuItem appMenuItem>`): 8 px corners, wash on hover and focus. */
@Directive({
  selector: '[appMenuItem]',
  host: {
    class:
      'flex w-full items-center gap-2.5 rounded-control border-0 bg-transparent px-2.5 py-2 text-left text-ui text-ink no-underline outline-none hover:bg-wash focus-visible:bg-wash aria-[current=true]:bg-inset',
  },
})
export class MenuItemDirective {}
