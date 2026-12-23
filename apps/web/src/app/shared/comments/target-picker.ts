import { signal } from '@angular/core';
import type { TextQuote } from '@changebook/format';

import { FIGURE_ATTR } from '../figure/figure-comments';
import {
  DOCK_ATTR,
  pickOfSelection,
  refOf,
  targetElementOf,
  targetsIn,
  UI_ATTR,
} from './dom';
import { lineInRange, lineTargetOf, spanRange } from './lines';
import { inOverlay } from './page-marks';

const PICKED = 'data-cb-picked';

const HOVER = 'data-cb-hover';

/** The target an event happened on, when it is one of the page (not in an overlay or the layer's own parts). */
const pageTarget = (node: EventTarget | null): Element | null => {
  const target = targetElementOf(node);
  return target === null || inOverlay(target) ? null : target;
};

/** A drag over diff lines (or a keyboard range): where it started and the range so far. */
interface LineRun {
  readonly from: string;
  readonly root: ParentNode;
  range: string;
  moved: boolean;
  last: Element;
}

/** The label at the top left of the target under the pointer or focus, in viewport pixels. */
export interface TargetLabel {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

/** The floating Comment button beside a selection outside comment mode. */
export interface FloatingComment {
  readonly x: number;
  readonly y: number;
  readonly element: Element;
  readonly quote: TextQuote;
}

/** What the picker asks of the comment layer. */
export interface PickerHost {
  readonly document: Document;
  /** Comment mode is on. */
  readonly on: () => boolean;
  /** Open the composer for `target` (a reference) at `element`, with a quote. */
  readonly open: (target: string, element: Element, quote?: TextQuote) => void;
  /** Say why nothing opened ("Select within one part"). */
  readonly hint: (text: string) => void;
  /** The label of a target element. */
  readonly labelOf: (element: Element) => string;
}

/**
 * Pointing at targets (add-web D9), from the document's events the comment layer passes on: in comment mode the
 * innermost target under the pointer or focus is outlined (`data-cb-hover`) and labelled, a click opens the
 * composer (links do not navigate; Alt-click does), pressing on a diff line and dragging over others or
 * Shift-clicking picks a range on the side of the first line, ↑/↓ move between lines and Shift+↑/↓ extend the range,
 * Enter opens the composer, and a selection inside one target becomes a quote (across two, a hint). Outside
 * comment mode a selection inside a target offers the floating Comment button. A finger only taps: it scrolls the
 * page, so touching neither outlines a target nor starts a range, and the tap's click opens the composer. After a
 * tap nothing is outlined either, until a mouse moves or Tab is pressed: neither the target that takes the focus back
 * from the composer, nor what a browser with a mouse finds under the last tap when the page scrolls.
 */
export class TargetPicker {
  /** The label of the target under the pointer or focus. */
  readonly label = signal<TargetLabel | null>(null);
  /** The floating Comment button, or null. */
  readonly floating = signal<FloatingComment | null>(null);

  hovered: Element | null = null;
  #run: LineRun | null = null;
  /** The last line picked by click, for Shift-click ranges. */
  #lastLine: string | null = null;
  #swallowClick = false;
  /** A finger was the last pointer. */
  #touched = false;
  /** Where the mouse was seen first after a finger: only a mouse seen elsewhere has really moved. */
  #mouseAt: { readonly x: number; readonly y: number } | null = null;

  constructor(private readonly host: PickerHost) {}

  /** Forgets the hover, the picked lines and a run (comment mode went off). */
  reset(): void {
    this.hover(null);
    this.clearPicked();
    this.#run = null;
  }

  /** Marks the picked target (or, for lines, the range) while the composer is open for it. */
  pick(element: Element, target: string, quoted: boolean): void {
    if (lineTargetOf(target) === undefined || quoted) {
      this.clearPicked();
      element.setAttribute(PICKED, '');
    } else if (!element.hasAttribute(PICKED)) {
      this.markRange(element.closest('.sheet') ?? this.host.document, target);
    }
  }

  /** Notes which pointer is in use; answers whether the event is a finger's, or a mouse's that did not move since. */
  #byFinger(event: PointerEvent): boolean {
    if (event.pointerType === 'touch') {
      this.#touched = true;
      this.#mouseAt = null;
      return true;
    }
    if (!this.#touched) return false;
    const at = this.#mouseAt;
    this.#mouseAt = { x: event.clientX, y: event.clientY };
    if (at === null || (at.x === event.clientX && at.y === event.clientY))
      return true;
    this.#touched = false;
    return false;
  }

  over(event: PointerEvent): void {
    if (this.#byFinger(event)) return;
    if (!this.host.on() || this.#run?.moved === true) return;
    this.hover(pageTarget(event.target));
  }

  focus(event: FocusEvent): void {
    if (!this.host.on() || this.#touched) return;
    const target = pageTarget(event.target);
    if (target !== null && target === event.target) this.hover(target);
  }

  hover(target: Element | null): void {
    if (target === this.hovered) return;
    this.hovered?.removeAttribute(HOVER);
    this.hovered = target;
    target?.setAttribute(HOVER, '');
    this.placeLabel();
  }

  placeLabel(): void {
    const target = this.hovered;
    if (target === null || !target.isConnected) {
      this.label.set(null);
      return;
    }
    const box = target.getBoundingClientRect();
    this.label.set({
      text: this.host.labelOf(target),
      x: box.left - 3,
      y: box.top - 4,
    });
  }

  down(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      this.#byFinger(event);
      this.hover(null);
      return;
    }
    this.#touched = false;
    if (!this.host.on() || event.button !== 0) return;
    const target = pageTarget(event.target);
    if (target === null || lineTargetOf(refOf(target)) === undefined) return;
    this.#run = {
      from: refOf(target),
      root: target.closest('.sheet') ?? this.host.document,
      range: refOf(target),
      moved: false,
      last: target,
    };
  }

  move(event: PointerEvent): void {
    this.#byFinger(event);
    const run = this.#run;
    if (run === null || (event.buttons & 1) === 0) return;
    const target = pageTarget(event.target);
    if (target === null) return;
    const range = spanRange(run.from, refOf(target));
    if (range === undefined || (refOf(target) === run.from && !run.moved))
      return;
    run.moved = true;
    this.host.document.getSelection()?.removeAllRanges();
    run.range = range;
    run.last = target;
    this.hover(null);
    this.markRange(run.root, range);
  }

  up(event: PointerEvent): void {
    const run = this.#run;
    this.#run = null;
    if (run === null || !run.moved) return;
    event.preventDefault();
    this.#swallowClick = true;
    this.#lastLine = run.range;
    this.host.open(run.range, run.last);
  }

  /** The browser took the pointer over (a pen that scrolls): the drag is off, and nothing opens. */
  cancel(): void {
    if (this.#run?.moved === true) this.clearPicked();
    this.#run = null;
  }

  selected(event: MouseEvent): void {
    if (this.overlayEvent(event)) return;
    // A figure viewed large has no text to select: a selection is the page's, behind it.
    if ((event.target as Element).closest(`[${FIGURE_ATTR}]`) !== null) return;
    const pick = pickOfSelection(this.host.document.getSelection());
    if (
      pick.kind === 'none' ||
      (pick.kind === 'quote' && inOverlay(pick.element))
    ) {
      this.floating.set(null);
      return;
    }
    if (this.host.on()) {
      this.#swallowClick = true;
      if (pick.kind === 'across') {
        this.host.hint('Select within one part to quote it.');
        return;
      }
      this.host.open(refOf(pick.element), pick.element, pick.quote);
      return;
    }
    if (pick.kind !== 'quote') {
      this.floating.set(null);
      return;
    }
    const range = this.host.document.getSelection()?.getRangeAt(0);
    const box = range?.getBoundingClientRect();
    if (box === undefined) return;
    this.floating.set({
      x: Math.min(
        box.right + 6,
        (this.host.document.defaultView?.innerWidth ?? 0) - 120,
      ),
      y: box.bottom + 6,
      element: pick.element,
      quote: pick.quote,
    });
  }

  /** The floating Comment button: the composer for the selection (outside comment mode). */
  commentSelection(): void {
    const f = this.floating();
    this.floating.set(null);
    if (f !== null) this.host.open(refOf(f.element), f.element, f.quote);
  }

  click(event: MouseEvent): void {
    if (!this.host.on()) return;
    if (this.#swallowClick) {
      this.#swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (this.overlayEvent(event)) return;
    const target = pageTarget(event.target);
    if (target === null || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    const ref = refOf(target);
    const range =
      event.shiftKey && this.#lastLine !== null
        ? spanRange(this.#lastLine, ref)
        : undefined;
    if (lineTargetOf(ref) !== undefined)
      this.#lastLine = range === undefined ? ref : this.#lastLine;
    this.host.open(range ?? ref, target);
  }

  key(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.#touched = false;
    if (!this.host.on() || event.defaultPrevented) return;
    const target = pageTarget(event.target);
    if (target === null || target !== event.target) return;
    const ref = refOf(target);
    if (event.key === 'Enter') {
      event.preventDefault();
      const run = this.#run;
      this.#run = null;
      this.host.open(run?.moved === true ? run.range : ref, target);
      return;
    }
    if (
      (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
      lineTargetOf(ref) === undefined
    )
      return;
    const root = target.closest('.sheet') ?? this.host.document;
    const lines = targetsIn(root).filter((el) => {
      const line = lineTargetOf(refOf(el));
      const here = lineTargetOf(ref);
      return line?.path === here?.path && line?.kind === here?.kind;
    });
    const next =
      lines[lines.indexOf(target) + (event.key === 'ArrowDown' ? 1 : -1)];
    if (next === undefined) return;
    event.preventDefault();
    if (event.shiftKey) {
      const run: LineRun = this.#run ?? {
        from: ref,
        root,
        range: ref,
        moved: false,
        last: target,
      };
      const range = spanRange(run.from, refOf(next));
      if (range !== undefined) {
        run.range = range;
        run.moved = true;
        run.last = next;
        this.markRange(root, range);
      }
      this.#run = run;
    } else {
      this.#run = null;
      this.clearPicked();
    }
    if (next instanceof HTMLElement || next instanceof SVGElement) next.focus();
  }

  overlayEvent(event: Event): boolean {
    const element = event.target instanceof Element ? event.target : null;
    return (
      element === null ||
      inOverlay(element) ||
      element.closest(`[${UI_ATTR}], [${DOCK_ATTR}]`) !== null
    );
  }

  markRange(root: ParentNode, range: string): void {
    this.clearPicked();
    for (const el of targetsIn(root))
      if (lineInRange(refOf(el), range)) el.setAttribute(PICKED, '');
  }

  clearPicked(): void {
    for (const el of this.host.document.querySelectorAll(`[${PICKED}]`))
      el.removeAttribute(PICKED);
  }
}
