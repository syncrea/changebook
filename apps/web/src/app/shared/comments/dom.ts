import { quoteOf, type TextQuote } from '@changebook/format';

/** The attribute every commentable element carries: its canonical reference (`walk:intro/1`, `patch:a.ts#L12`). */
export const TARGET_ATTR = 'data-cb-target';
/** Optional: the label the outline shows instead of the one made from the reference. */
export const LABEL_ATTR = 'data-cb-label';
/**
 * On a second element of the same target (the lower box of a participant): it picks the target like the first one, but
 * has no pin and no stop of the Tab key, and what looks for the target finds the first one.
 */
export const TWIN_ATTR = 'data-cb-twin';
/** Optional, inside a target: where its pin goes (a diff line's code cell); without one the pin floats at its top right. */
export const PIN_SLOT_ATTR = 'data-cb-pin';
/** An empty element a diff renders after a line, where open threads of that line dock (value: the line's reference). */
export const DOCK_ATTR = 'data-cb-dock';
/**
 * An empty element a container (the context pane) gives the composer: a target inside the same container docks
 * the composer there instead of floating it next to the target (value-less).
 */
export const COMPOSER_DOCK_ATTR = 'data-cb-composer';
/** On a container whose targets dock the composer in its {@link COMPOSER_DOCK_ATTR} slot. */
export const COMPOSER_AREA_ATTR = 'data-cb-composer-area';

/** The slot a target's composer docks in, or null when it floats. */
export const composerDockOf = (target: Element): HTMLElement | null =>
  target
    .closest(`[${COMPOSER_AREA_ATTR}]`)
    ?.querySelector<HTMLElement>(`[${COMPOSER_DOCK_ATTR}]`) ?? null;

/** Marks what comment mode itself puts into the page (pins, docked threads): never a target, never quoted. */
export const UI_ATTR = 'data-cb-ui';

export const TARGET_SELECTOR = `[${TARGET_ATTR}]`;

/** The innermost target holding `node`, or null; nothing inside comment mode's own parts or a dock counts. */
export const targetElementOf = (
  node: EventTarget | Node | null,
): Element | null => {
  const element =
    node instanceof Element
      ? node
      : node instanceof Node
        ? node.parentElement
        : null;
  if (element === null) return null;
  // The layer's parts, docked threads and a target's own pin (it folds its dock) are no places to comment on.
  if (
    element.closest(`[${UI_ATTR}], [${DOCK_ATTR}], [${PIN_SLOT_ATTR}]`) !== null
  )
    return null;
  return element.closest<Element>(TARGET_SELECTOR);
};

/** The reference of a target element. */
export const refOf = (element: Element): string =>
  element.getAttribute(TARGET_ATTR) ?? '';

/** The text nodes of a target, in order, without comment mode's own parts (pins say "1"). */
const textNodesOf = (element: Element): Text[] => {
  const nodes: Text[] = [];
  const walker = element.ownerDocument.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) =>
        node.parentElement?.closest(`[${UI_ATTR}]`) === null ||
        node.parentElement === null
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_REJECT,
    },
  );
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode())
    nodes.push(n as Text);
  return nodes;
};

/** The text of a target as a reader sees it (without pins). */
export const textOf = (element: Element): string =>
  textNodesOf(element)
    .map((n) => n.data)
    .join('');

/** The character offset of a boundary point (node, offset) inside a target's text. */
const offsetOf = (
  nodes: readonly Text[],
  node: Node,
  offset: number,
): number => {
  const point = node.ownerDocument?.createRange();
  if (point === undefined) return 0;
  point.setStart(node, offset);
  point.collapse(true);
  let at = 0;
  for (const text of nodes) {
    if (text === node) return at + offset;
    if (point.comparePoint(text, text.data.length) > 0) return at;
    at += text.data.length;
  }
  return at;
};

/** What a text selection picks (add-web D9). */
export type SelectionPick =
  | { readonly kind: 'none' }
  /** It spans two targets: nothing opens, a hint says to select within one part. */
  | { readonly kind: 'across' }
  | {
      readonly kind: 'quote';
      readonly element: Element;
      readonly quote: TextQuote;
    };

/** The nearest target holding both `start` and `end` (two items of one list: the list or its section), or null. */
const commonTarget = (start: Element, end: Element): Element | null => {
  for (
    let at: Element | null = start;
    at !== null;
    at = at.parentElement?.closest(TARGET_SELECTOR) ?? null
  )
    if (at.contains(end)) return at;
  return null;
};

/**
 * The pick of a selection: a quote inside the nearest target that holds both of its ends (add-list-items-and-quick-
 * decisions D6), a selection across targets no target holds, or nothing worth quoting.
 */
export const pickOfSelection = (selection: Selection | null): SelectionPick => {
  if (selection === null || selection.isCollapsed || selection.rangeCount === 0)
    return { kind: 'none' };
  const range = selection.getRangeAt(0);
  if (range.toString().trim() === '') return { kind: 'none' };
  const first = targetElementOf(range.startContainer);
  const last = targetElementOf(range.endContainer);
  if (first === null && last === null) return { kind: 'none' };
  const start =
    first === null || last === null ? null : commonTarget(first, last);
  if (start === null) return { kind: 'across' };
  const nodes = textNodesOf(start);
  const text = nodes.map((n) => n.data).join('');
  let from = offsetOf(nodes, range.startContainer, range.startOffset);
  let to = offsetOf(nodes, range.endContainer, range.endOffset);
  // Trim the whitespace a double-click or a sloppy drag takes along.
  while (from < to && /\s/.test(text[from] ?? '')) from++;
  while (to > from && /\s/.test(text[to - 1] ?? '')) to--;
  if (from >= to) return { kind: 'none' };
  return { kind: 'quote', element: start, quote: quoteOf(text, from, to) };
};

/**
 * The range of a quote inside a target, for its highlight (the occurrence whose prefix matches best), or
 * undefined when the text is not there any more.
 */
export const rangeOfQuote = (
  element: Element,
  quote: TextQuote,
): Range | undefined => {
  const nodes = textNodesOf(element);
  const text = nodes.map((n) => n.data).join('');
  let best = -1;
  for (
    let at = text.indexOf(quote.exact);
    at !== -1;
    at = text.indexOf(quote.exact, at + 1)
  ) {
    if (best === -1) best = at;
    if (
      text.slice(Math.max(0, at - quote.prefix.length), at) === quote.prefix
    ) {
      best = at;
      break;
    }
  }
  if (best === -1) return undefined;
  const point = (offset: number): [Text, number] | undefined => {
    let at = 0;
    for (const node of nodes) {
      if (offset <= at + node.data.length) return [node, offset - at];
      at += node.data.length;
    }
    return undefined;
  };
  const start = point(best);
  const end = point(best + quote.exact.length);
  if (start === undefined || end === undefined) return undefined;
  const range = element.ownerDocument.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  return range;
};

/** The targets in a root, in document order. */
export const targetsIn = (root: ParentNode): readonly Element[] =>
  [...root.querySelectorAll<Element>(TARGET_SELECTOR)].filter(
    (el) => el.closest(`[${UI_ATTR}]`) === null,
  );

/** The targets in a root without their second handles: one element per place. */
export const placesIn = (root: ParentNode): readonly Element[] =>
  targetsIn(root).filter((el) => !el.hasAttribute(TWIN_ATTR));

/** The element of a target that has its pin and takes the focus: itself, or for a second handle the first element. */
export const mainOf = (target: Element): Element =>
  target.hasAttribute(TWIN_ATTR)
    ? (placesIn(target.closest('svg') ?? target.ownerDocument).find(
        (el) => refOf(el) === refOf(target),
      ) ?? target)
    : target;

/** Gives the focus to a target, HTML or a part of a diagram, without scrolling to it. */
export const focusPlace = (target: Element): void => {
  const main = mainOf(target);
  if (main instanceof HTMLElement || main instanceof SVGElement)
    main.focus({ preventScroll: true });
};

/** A selector for elements whose `attr` is exactly `value` (references hold `#`, `/`, `'`; quotes are escaped). */
export const attrSelector = (attr: string, value: string): string =>
  `[${attr}="${value.replace(/["\\]/g, '\\$&')}"]`;

/** The first element carrying `attr="value"` in a root. */
export const byAttr = <T extends Element = HTMLElement>(
  root: ParentNode,
  attr: string,
  value: string,
): T | null => root.querySelector<T>(attrSelector(attr, value));
