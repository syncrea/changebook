import { computed, Directive, input } from '@angular/core';

/**
 * `default`: paper with an edge border. `primary`: ink, the one action that moves on (Approve), one per view.
 * `pencil`: adding a comment, and the Comment toggle while pressed. `ghost`: transparent, quiet on hover.
 * `danger`: removes something for good (the delete dialog's confirm), the deletion's red.
 * `changes`: a default button in the changes-requested amber (the verdict row's "Request changes").
 */
export type ButtonVariant =
  | 'default'
  | 'primary'
  | 'pencil'
  | 'ghost'
  | 'danger'
  | 'changes';

/**
 * `md`: 34 px, the header and dialogs. `compact`: 30 px with `md`'s type, the composer, the feedback bar and the
 * pane's header (beside `icon-sm`). `sm`: 28 px, inside threads and the pane. `icon`/`icon-sm`: 34/30 px squares.
 * Pick a size rather than overriding the height with a class: the size's own height wins.
 */
export type ButtonSize = 'md' | 'compact' | 'sm' | 'icon' | 'icon-sm';

const BASE =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap border font-medium no-underline ' +
  'transition-[background-color,border-color,color,box-shadow] duration-(--app-press) ease-app ' +
  'disabled:cursor-default disabled:opacity-45';

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  default:
    'border-edge bg-paper text-ink hover:border-crease hover:bg-wash active:bg-inset',
  primary: 'border-ink bg-ink text-paper hover:bg-charcoal',
  pencil: 'border-pencil bg-pencil text-paper hover:bg-pencil-text',
  ghost: 'border-transparent bg-transparent text-ink hover:bg-quiet',
  danger: 'border-del-text bg-del-text text-paper hover:bg-del-text/90',
  changes:
    'border-edge bg-paper text-changes-text hover:border-crease hover:bg-changes-tint active:bg-changes-tint',
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  md: 'h-8.5 rounded-control px-3 text-button',
  compact: 'h-7.5 rounded-control px-3 text-button',
  sm: 'h-7 rounded-control px-2.5 text-label',
  icon: 'size-8.5 shrink-0 rounded-control p-0',
  'icon-sm': 'size-7.5 shrink-0 rounded-control p-0',
};

/**
 * The app's buttons (DESIGN.md "Buttons"), on a native `<button>` or a link, so focus, forms and keyboard use
 * stay the browser's. Icon-only buttons need an `aria-label`. `aria-pressed="true"` turns a toggle pencil
 * (the Comment button in comment mode).
 *
 * ```html
 * <button type="button" appButton variant="primary"><app-icon name="check" />Approve</button>
 * <button type="button" appButton size="icon" variant="ghost" aria-label="More actions">…</button>
 * ```
 */
@Directive({
  selector: 'button[appButton], a[appButton]',
  host: { '[class]': 'classes()' },
})
export class ButtonDirective {
  readonly variant = input<ButtonVariant>('default');
  readonly size = input<ButtonSize>('md');

  readonly classes = computed(
    () =>
      `${BASE} ${VARIANTS[this.variant()]} ${SIZES[this.size()]} ` +
      'aria-pressed:border-pencil aria-pressed:bg-pencil aria-pressed:text-paper',
  );
}
