import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  Injector,
  type ComponentRef,
} from '@angular/core';
import type { Thread } from '@changebook/format/contract';

import { placedTarget } from '../../data/threads.store';
import { FIGURE_ATTR } from '../figure/figure-comments';
import {
  attrSelector,
  byAttr,
  DOCK_ATTR,
  placesIn,
  rangeOfQuote,
  refOf,
  TARGET_ATTR,
  TWIN_ATTR,
  UI_ATTR,
} from './dom';
import { ownPinOf, placePin, type PinGroup } from './pins';
import {
  ThreadStackComponent,
  type StackAction,
} from './thread-stack.component';

/** The name of the highlight that marks quotes (`::highlight(cb-quote)` in styles.css). */
export const QUOTE_HIGHLIGHT = 'cb-quote';

/**
 * Whether an element lives in an overlay (a menu, the composer, a dialog, a hover preview), not in the page. A figure
 * viewed large counts as the page: its places can be commented on.
 */
export const inOverlay = (element: Element): boolean =>
  element
    .closest(`.cdk-overlay-container, [${FIGURE_ATTR}]`)
    ?.hasAttribute(FIGURE_ATTR) === false;

/** What the marks show right now. */
export interface MarksState {
  readonly groups: ReadonlyMap<string, PinGroup>;
  /** Pin references whose docked threads are folded away. */
  readonly folded: ReadonlySet<string>;
  /** The pin reference whose popover is open, or null. */
  readonly popover: string | null;
  /** Comment mode is on: targets get `tabindex="0"`. */
  readonly commenting: boolean;
  /** The threads that show at their place, for the quote highlights. */
  readonly placed: readonly Thread[];
  readonly bundleId: string;
}

/** What the marks ask of the comment layer. */
export interface MarksHost {
  readonly document: Document;
  readonly environment: EnvironmentInjector;
  readonly injector: Injector;
  readonly appRef: ApplicationRef;
  readonly pinClicked: (target: Element) => void;
  readonly act: (action: StackAction) => void;
}

interface Dock {
  readonly host: HTMLElement;
  readonly ref: ComponentRef<ThreadStackComponent>;
}

type HighlightRegistry = Map<string, unknown>;

const highlights = (): HighlightRegistry | undefined =>
  (globalThis.CSS as { highlights?: HighlightRegistry } | undefined)
    ?.highlights;

/**
 * What the comment layer puts into the parts of others (add-web D9), kept in step with the page: a pin on every
 * target with threads (one, also where a target has a second handle), the threads docked into every `data-cb-dock` slot (Angular components made into the slot),
 * the quote highlights, and `tabindex="0"` on targets while comment mode is on. {@link sync} is idempotent: it
 * changes the page only where something differs, so the layer can run it on every change of the page.
 */
export class PageMarks {
  readonly #pins = new Map<Element, HTMLButtonElement>();
  readonly #docks = new Map<Element, Dock>();
  readonly #tabbed = new Set<Element>();

  constructor(private readonly host: MarksHost) {}

  /** The pins on the page with their targets: the layer's, and those targets draw themselves. */
  pins(): readonly (readonly [Element, HTMLButtonElement])[] {
    const own = placesIn(this.host.document).flatMap((target) => {
      const pin = ownPinOf(target);
      return pin === undefined || inOverlay(target)
        ? []
        : [[target, pin] as const];
    });
    return [...this.#pins.entries(), ...own];
  }

  /** The dock slot of a line on the page, or null. */
  dockOf(ref: string): HTMLElement | null {
    const dock = byAttr(this.host.document, DOCK_ATTR, ref);
    return dock === null || inOverlay(dock) ? null : dock;
  }

  sync(state: MarksState): void {
    const seen = new Set<Element>();
    for (const target of placesIn(this.host.document)) {
      if (inOverlay(target)) continue;
      if (state.commenting && !target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '0');
        this.#tabbed.add(target);
      }
      const ref = refOf(target);
      const group = state.groups.get(ref);
      if (group === undefined || ownPinOf(target) !== undefined) continue;
      const known = this.#pins.get(target);
      const pin = placePin(target, group, known);
      if (known === undefined) {
        pin.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.host.pinClicked(target);
        });
        this.#pins.set(target, pin);
      }
      const expanded = String(
        this.dockOf(ref) !== null
          ? !state.folded.has(ref)
          : state.popover === ref,
      );
      if (pin.getAttribute('aria-expanded') !== expanded)
        pin.setAttribute('aria-expanded', expanded);
      seen.add(target);
    }
    for (const [target, pin] of this.#pins)
      if (!seen.has(target) || !target.isConnected) {
        pin.remove();
        this.#pins.delete(target);
      }
    if (!state.commenting) this.untab();
    this.#syncDocks(state);
    this.#syncHighlights(state.placed);
  }

  /** Takes back the `tabindex` comment mode gave. */
  untab(): void {
    for (const element of this.#tabbed) element.removeAttribute('tabindex');
    this.#tabbed.clear();
  }

  /** Removes every mark from the page. */
  clear(): void {
    this.untab();
    for (const pin of this.#pins.values()) pin.remove();
    this.#pins.clear();
    for (const dock of this.#docks.values()) this.#drop(dock);
    this.#docks.clear();
    highlights()?.delete(QUOTE_HIGHLIGHT);
  }

  #syncDocks(state: MarksState): void {
    const slots = [
      ...this.host.document.querySelectorAll<HTMLElement>(`[${DOCK_ATTR}]`),
    ];
    for (const [slot, dock] of this.#docks)
      if (!slot.isConnected || !slots.includes(slot as HTMLElement)) {
        this.#drop(dock);
        this.#docks.delete(slot);
      }
    for (const slot of slots) {
      // A slot whose owner renders the threads itself (`THREAD_DOCK`) is left alone.
      if (!this.#docks.has(slot) && slot.children.length > 0) continue;
      const ref = slot.getAttribute(DOCK_ATTR) ?? '';
      const threads = state.groups.get(ref)?.threads ?? [];
      const known = this.#docks.get(slot);
      if (threads.length === 0) {
        if (known !== undefined) {
          this.#drop(known);
          this.#docks.delete(slot);
        }
        continue;
      }
      const dock = known ?? this.#make(slot);
      dock.ref.setInput('threads', threads);
      dock.ref.setInput('bundleId', state.bundleId);
      dock.ref.setInput('look', 'docked');
      const hidden = state.folded.has(ref);
      if (dock.host.hidden !== hidden) dock.host.hidden = hidden;
    }
  }

  /** A thread stack made into a dock slot (inside a host of its own, so the slot stays the diff's). */
  #make(slot: Element): Dock {
    const host = this.host.document.createElement('div');
    host.setAttribute(UI_ATTR, 'dock');
    slot.append(host);
    const ref = createComponent(ThreadStackComponent, {
      environmentInjector: this.host.environment,
      elementInjector: this.host.injector,
      hostElement: host,
    });
    ref.instance.act.subscribe((action) => this.host.act(action));
    this.host.appRef.attachView(ref.hostView);
    const dock = { host, ref };
    this.#docks.set(slot, dock);
    return dock;
  }

  #drop(dock: Dock): void {
    this.host.appRef.detachView(dock.ref.hostView);
    dock.ref.destroy();
    dock.host.remove();
  }

  /** Quotes highlighted in their targets (the CSS Custom Highlight API; where missing, no highlight). */
  #syncHighlights(placed: readonly Thread[]): void {
    const Highlight = (
      globalThis as { Highlight?: new (...ranges: Range[]) => unknown }
    ).Highlight;
    const registry = highlights();
    if (Highlight === undefined || registry === undefined) return;
    const ranges: Range[] = [];
    for (const thread of placed) {
      const quote = thread.anchor.quote;
      if (quote === undefined) continue;
      for (const element of this.host.document.querySelectorAll(
        `${attrSelector(TARGET_ATTR, placedTarget(thread))}:not([${TWIN_ATTR}])`,
      )) {
        const range = rangeOfQuote(element, quote);
        if (range !== undefined) ranges.push(range);
      }
    }
    registry.set(QUOTE_HIGHLIGHT, new Highlight(...ranges));
  }
}
