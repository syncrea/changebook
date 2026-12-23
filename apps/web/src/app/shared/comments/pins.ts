import type { Thread } from '@changebook/format/contract';

import { placedTarget } from '../../data/threads.store';
import { FIGURE_ATTR } from '../figure/figure-comments';
import { PIN_SLOT_ATTR, TARGET_SELECTOR, UI_ATTR } from './dom';
import { PIN_TONES, pinTone, type PinTone } from './pin-tone';
import { pinTargetOf } from './lines';

export { pinTone, type PinTone } from './pin-tone';

/** The threads whose pin sits on one element. */
export interface PinGroup {
  /** The element's reference (for a range of lines, its last line). */
  readonly ref: string;
  readonly threads: readonly Thread[];
  /** The number the pin shows: its first thread's. */
  readonly number: number;
  readonly tone: PinTone;
}

/** The number of every thread of a version: its place in the list, from 1 (pins and the Feedback list agree). */
export const threadNumbers = (
  threads: readonly Thread[],
): ReadonlyMap<string, number> =>
  new Map(threads.map((thread, i) => [thread.id, i + 1]));

/** The pins of the threads that show at their place, by the reference of the element each sits on. */
export const pinGroupsOf = (
  placed: readonly Thread[],
  numbers: ReadonlyMap<string, number>,
): ReadonlyMap<string, PinGroup> => {
  const byRef = new Map<string, Thread[]>();
  for (const thread of placed) {
    const ref = pinTargetOf(placedTarget(thread));
    byRef.set(ref, [...(byRef.get(ref) ?? []), thread]);
  }
  return new Map(
    [...byRef].map(([ref, threads]) => [
      ref,
      {
        ref,
        threads,
        number: Math.min(...threads.map((t) => numbers.get(t.id) ?? 0)),
        tone: pinTone(threads),
      },
    ]),
  );
};

const BASE =
  'z-4 grid size-5.5 shrink-0 cursor-pointer place-items-center rounded-pin p-0 font-sans text-tag font-semibold leading-none transition-transform duration-(--app-press) ease-app';
/** The pin's place, with the lift by 1px under the mouse. */
const WHERE = {
  /** At the top right of a block or card, in its side padding; the pane's is as narrow as a phone's. */
  float:
    'absolute top-0.5 -right-9 max-phone:-top-3.5 max-phone:-right-2.5 in-data-cb-composer-area:-top-3.5 in-data-cb-composer-area:-right-2.5 in-data-cb-figure:-top-3.5 in-data-cb-figure:-right-2.5 hover:-translate-y-px',
  /** Beside a table row, at the height of its first line; on phones and in the pane on the row's right end, half in the margin. */
  row: 'absolute top-1.5 -right-9 max-phone:top-1 max-phone:-right-3.5 in-data-cb-composer-area:top-1 in-data-cb-composer-area:-right-3.5 hover:-translate-y-px',
  /** In a slot the target gave (a diff line's code cell). */
  slot: 'relative size-5 hover:-translate-y-px',
  /** Over a diagram node: its middle on the corner of the node's box, so the lift counts from there. */
  overlay:
    'absolute -translate-x-1/2 -translate-y-1/2 hover:-translate-y-[calc(50%+1px)]',
} as const;

const SVG = 'http://www.w3.org/2000/svg';

/** The check of a resolved pin (lucide `check`), drawn without markup strings. */
const checkMark = (doc: Document): SVGSVGElement => {
  const svg = doc.createElementNS(SVG, 'svg');
  for (const [name, value] of [
    ['viewBox', '0 0 24 24'],
    ['class', 'size-3'],
    ['fill', 'none'],
    ['stroke', 'currentColor'],
    ['stroke-width', '2.25'],
    ['stroke-linecap', 'round'],
    ['stroke-linejoin', 'round'],
    ['aria-hidden', 'true'],
  ])
    svg.setAttribute(name, value);
  const path = doc.createElementNS(SVG, 'path');
  path.setAttribute('d', 'M20 6 9 17l-5-5');
  svg.append(path);
  return svg;
};

/** The target's own `data-cb-pin` element (not one of a target inside it), if any. */
const pinSlotOf = (target: Element): HTMLElement | undefined =>
  [...target.querySelectorAll<HTMLElement>(`[${PIN_SLOT_ATTR}]`)].find(
    (s) => s.closest(TARGET_SELECTOR) === target,
  );

/**
 * Whether the target draws its own pin: its `data-cb-pin` is a button (a diff line whose threads dock under it
 * folds and unfolds them with its own pin). The layer then adds none.
 */
export const ownPinOf = (target: Element): HTMLButtonElement | undefined => {
  const slot = pinSlotOf(target);
  return slot instanceof HTMLButtonElement ? slot : undefined;
};

/** Where a pin goes for a target: its slot, the last cell of a row, over an SVG node, or the target itself. */
const hostOf = (
  target: Element,
): { readonly host: HTMLElement; readonly where: keyof typeof WHERE } => {
  const slot = pinSlotOf(target);
  if (slot !== undefined) return { host: slot, where: 'slot' };
  if (target instanceof HTMLTableRowElement) {
    const cell = target.cells[target.cells.length - 1];
    if (cell !== undefined) return { host: cell, where: 'row' };
  }
  if (!(target instanceof HTMLElement)) {
    let host: Element | null = target.parentElement;
    while (host !== null && !(host instanceof HTMLElement))
      host = host.parentElement;
    if (host instanceof HTMLElement) return { host, where: 'overlay' };
  }
  return { host: target as HTMLElement, where: 'float' };
};

/** Puts (or keeps) a pin for `group` on `target`; returns the pin button. */
export const placePin = (
  target: Element,
  group: PinGroup,
  existing: HTMLButtonElement | undefined,
): HTMLButtonElement => {
  const { host, where } = hostOf(target);
  const pin = existing ?? target.ownerDocument.createElement('button');
  pin.type = 'button';
  pin.setAttribute(UI_ATTR, 'pin');
  pin.dataset['cbPinFor'] = group.ref;
  pin.className = `${BASE} ${PIN_TONES[group.tone]} ${WHERE[where]}`;
  const count = group.threads.length;
  const label =
    group.tone === 'done'
      ? `Resolved thread${count === 1 ? '' : 's'}`
      : group.tone === 'draft'
        ? `Draft comment${count === 1 ? '' : 's'}`
        : `Open thread${count === 1 ? '' : 's'}`;
  pin.setAttribute(
    'aria-label',
    `${label} ${group.number}${count > 1 ? ` and ${count - 1} more` : ''}`,
  );
  // Only touch the content when it changes: the layer watches the page for changes.
  const content =
    group.tone === 'done'
      ? 'check'
      : count > 1
        ? `${group.number}+`
        : `${group.number}`;
  if (pin.dataset['cbContent'] !== content) {
    pin.dataset['cbContent'] = content;
    if (content === 'check')
      pin.replaceChildren(checkMark(target.ownerDocument));
    else pin.textContent = content;
  }
  if (where !== 'slot' && host.getAttribute('data-cb-anchored') === null)
    host.setAttribute('data-cb-anchored', '');
  if (where === 'overlay') {
    // The host scrolls a wide diagram sideways on phones, and the pin with it: its place counts from the content.
    const box = (
      target.querySelector(':scope > .cb-area') ?? target
    ).getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    if (host.closest(`[${FIGURE_ATTR}]`) !== null) {
      // The viewer zooms by the host's size: in shares of it the pin stays on its part.
      pin.style.left = `${(100 * (box.right - frame.left)) / frame.width}%`;
      pin.style.top = `${(100 * (box.top - frame.top)) / frame.height}%`;
    } else {
      pin.style.left = `${box.right - frame.left + host.scrollLeft}px`;
      pin.style.top = `${box.top - frame.top + host.scrollTop}px`;
    }
  }
  if (pin.parentElement !== host) host.append(pin);
  return pin;
};
