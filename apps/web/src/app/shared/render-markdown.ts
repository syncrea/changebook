import type { SafeHtml } from '@angular/platform-browser';
import type { DomSanitizer } from '@angular/platform-browser';
import {
  formatReference,
  isExternalLink,
  itemAt,
  itemNumber,
  listItems,
  MAX_ITEM_DEPTH,
  parseReference,
  parseTarget,
  slug,
  tableRows,
  type MarkdownItems,
  type Option,
  type Reference,
  type ReferenceKind,
} from '@changebook/format';
import DOMPurify from 'dompurify';
import { Marked } from 'marked';

import { VIEW_LARGE_ATTR, VIEW_LARGE_CLASSES } from './figure/figure';
import { ICONS, type IconName } from './icons';

/**
 * The one place of the web that trusts HTML (add-web D8; a lint rule keeps `bypassSecurityTrust…` out of every
 * other file). Markdown from a bundle or a comment goes: `marked` (raw HTML tokens become text) → DOMPurify with
 * Markdown's elements and only reference, `http(s)` and `mailto` URLs → our own pass over the sanitized DOM
 * (reference chips, external links, `asset:` images, utility classes) → `trustHtml`. Mermaid's SVG goes through
 * `sanitizeSvg` the same way.
 */

/** How a rendering treats images and references. */
export interface MarkdownOptions {
  /** The URL of an `asset:` image (the version's files route); without it images show as their alt text. */
  readonly assetUrl?: (path: string) => string;
  /** Whether a reference resolves in the version shown; a chip that does not gets marked. */
  readonly resolves?: (ref: string) => boolean;
  /** `inline`: one paragraph's content without the `<p>` (a step heading, a summary in a line). */
  readonly inline?: boolean;
  /**
   * The reference whose Markdown this is (add-list-items-and-quick-decisions D6): its list items become targets
   * `<target>~<path>` and its option lists become decision slots, and its table rows become targets `<target>~r<n>`
   * (add-rows-and-diagram-parts D2). Without it lists and tables stay plain.
   */
  readonly target?: string;
  /** Top-level items of the same target in Markdown rendered before this one (a section cut around task rows). */
  readonly itemOffset?: number;
  /** The path of each top-level item in the target, when they do not simply count on; one without a path stays plain. */
  readonly itemPaths?: readonly (readonly number[])[];
  /** Table rows of the same target before this Markdown (in runs rendered before it, or not shown as rows). */
  readonly rowOffset?: number;
  /** How many rows the target has in all; a row past them is not its own and stays plain. */
  readonly rowCount?: number;
  /** The target's own options given from outside (a walkthrough block whose option list follows it): a slot at the end. */
  readonly decision?: readonly Option[];
}

/** On an empty element where the decision control of a target goes (value: the target's reference). */
export const DECISION_ATTR = 'data-cb-decision';
/** On a decision slot: its options as JSON (`[{ id, label, recommended? }]`). */
export const OPTIONS_ATTR = 'data-cb-options';

/** The elements Markdown makes; everything else is removed. */
const ALLOWED_TAGS = [
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'code',
  'pre',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'blockquote',
  'a',
  'img',
  'em',
  'strong',
  'del',
  'hr',
  'br',
  'input',
];

const ALLOWED_ATTR = [
  'href',
  'src',
  'alt',
  'title',
  'type',
  'checked',
  'disabled',
  'start',
  'align',
];

/** References (`bundle` alone included), `https:`, `http:` and `mailto:`; nothing relative, no other scheme. */
const ALLOWED_URI =
  /^(?:(?:patch|code|spec|openspec|walk|asset):|bundle$|https?:\/\/|mailto:)/i;

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** `marked` with GFM, where raw HTML is shown as the text it is. */
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
  },
});

/** Utility classes per element of rendered Markdown (the story's type, DESIGN.md "Typography"). */
const PROSE: Readonly<Record<string, string>> = {
  p: 'my-0 [&:not(:last-child)]:mb-4',
  h1: 'mt-6 mb-3 text-title text-ink',
  h2: 'mt-6 mb-3 text-title text-ink',
  h3: 'mt-6 mb-2 text-title text-ink',
  h4: 'mt-5 mb-2 text-ui font-strong text-ink',
  h5: 'mt-5 mb-2 text-ui font-strong text-ink',
  h6: 'mt-5 mb-2 text-ui font-strong text-graphite',
  ul: 'my-0 mb-4 list-disc pl-6 last:mb-0 marker:text-mist',
  ol: 'my-0 mb-4 list-decimal pl-6 last:mb-0 marker:font-mono marker:text-label marker:text-mist',
  li: 'mb-1 pl-1',
  blockquote: 'mx-0 my-0 mb-4 border-l-2 border-crease pl-4 text-graphite',
  pre: 'my-0 overflow-x-auto rounded-card border border-hairline bg-wash px-4 py-3.5 text-address leading-[1.6] text-ink',
  code: 'rounded-small bg-inset px-1.25 py-px text-[0.86em] text-ink',
  table: 'mb-4 w-full border-collapse text-ui',
  th: 'border-b border-crease px-2 py-1.5 text-left font-strong text-ink',
  td: 'border-b border-seam px-2 py-1.5 align-top',
  hr: 'my-6 border-0 border-t border-seam',
  img: 'block h-auto max-w-full rounded-card border border-hairline',
  em: 'italic',
  strong: 'font-semibold text-ink',
  del: 'text-mist',
  input: 'mr-1.5 align-middle accent-ink',
};

/** The kind icon of a reference chip (as in the context pane's head). */
const CHIP_ICONS: Readonly<Record<ReferenceKind, IconName>> = {
  patch: 'diff',
  code: 'code',
  spec: 'spec',
  openspec: 'design',
  walk: 'walkthrough',
  asset: 'image',
  bundle: 'walkthrough',
};

/** A reference chip (DESIGN.md "Reference Chips"): inset, hover lifts to paper, open takes the highlighter. */
const CHIP =
  'inline-flex max-w-full items-center gap-1.25 rounded-small border border-hairline bg-inset pr-1.75 pl-1.25 align-baseline mx-px text-ui leading-[1.55] font-medium text-ink no-underline whitespace-nowrap ' +
  'transition-[background-color,border-color,box-shadow] duration-(--app-press) ease-app ' +
  'hover:border-crease hover:bg-paper hover:shadow-chip ' +
  'aria-expanded:border-mark-edge aria-expanded:bg-mark aria-expanded:hover:bg-mark ' +
  'data-missing:border-dashed data-missing:text-mist';
const CHIP_TEXT = 'min-w-0 truncate [&_code]:font-mono [&_code]:text-address';
const CHIP_LINES =
  'font-mono text-label font-normal text-mist [[aria-expanded=true]_&]:text-graphite max-phone:hidden';
const CHIP_KIND = 'font-mono text-label font-semibold text-graphite';
const EXTERNAL =
  'text-ink underline decoration-crease underline-offset-[3px] hover:decoration-ink';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** `data-cb-target` (as in `comments/dom.ts`; kept here so rendering does not depend on comment mode). */
const TARGET_ATTR_NAME = 'data-cb-target';
/** `data-cb-ui` (as in `comments/dom.ts`): what the app puts into content, never a target. */
const UI_ATTR_NAME = 'data-cb-ui';

/** A lucide icon of {@link ICONS} as an SVG element, built from the same drawing `app-icon` uses. */
const iconElement = (doc: Document, name: IconName, size: string): Element => {
  const svg = doc.createElementNS(SVG_NS, 'svg');
  for (const [key, value] of Object.entries({
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.75',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: `${size} shrink-0`,
  }))
    svg.setAttribute(key, value);
  for (const [tag, attrs] of ICONS[name]) {
    const part = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs))
      if (value !== undefined && key !== 'key')
        part.setAttribute(key, String(value));
    svg.append(part);
  }
  return svg;
};

const linesText = (ref: Reference): string | undefined => {
  if ((ref.kind !== 'patch' && ref.kind !== 'code') || ref.lines === undefined)
    return undefined;
  const { first, last, side } = ref.lines;
  return `${side === 'old' ? 'old ' : ''}L${first}${last === first ? '' : `–${last}`}`;
};

/** `D3` for a design decision's section (`openspec:design#d3`), shown before the chip's text. */
const kindText = (ref: Reference, text: string): string | undefined => {
  if (ref.kind !== 'openspec' || ref.document !== 'design') return undefined;
  const decision = /^d(\d+)$/.exec(ref.anchor ?? '');
  if (decision === null) return undefined;
  const label = `D${decision[1]}`;
  return text.trim().toUpperCase().startsWith(label) ? undefined : label;
};

const fallbackText = (ref: Reference): string => {
  switch (ref.kind) {
    case 'patch':
    case 'code':
    case 'asset':
      return ref.path.split('/').at(-1) ?? ref.path;
    case 'spec':
      return ref.requirement ?? ref.capability;
    case 'openspec':
      return ref.anchor ?? ref.document;
    case 'walk':
      return ref.step;
    case 'bundle':
      return 'The change';
  }
};

/** Replaces an element by its children (a link that may not be one stays as its text). */
const unwrap = (element: Element): void => {
  element.replaceWith(...Array.from(element.childNodes));
};

const makeChip = (
  link: HTMLAnchorElement,
  ref: Reference,
  options: MarkdownOptions,
): void => {
  const doc = link.ownerDocument;
  const canonical = formatReference(ref);
  const text = link.textContent ?? '';
  const content = doc.createElement('span');
  content.className = CHIP_TEXT;
  content.append(...Array.from(link.childNodes));
  if (text.trim() === '') content.textContent = fallbackText(ref);
  for (const code of Array.from(content.querySelectorAll('code')))
    code.removeAttribute('class');
  link.setAttribute('href', `?ref=${encodeURIComponent(canonical)}`);
  link.setAttribute('data-ref', canonical);
  link.setAttribute('data-ref-kind', ref.kind);
  link.setAttribute('aria-expanded', 'false');
  link.className = CHIP;
  if (options.resolves !== undefined && !options.resolves(canonical)) {
    link.setAttribute('data-missing', '');
    link.setAttribute('title', `${canonical} is not in this version`);
  } else link.setAttribute('title', canonical);
  link.append(iconElement(doc, CHIP_ICONS[ref.kind], 'size-3.5 text-graphite'));
  const kind = kindText(ref, text);
  if (kind !== undefined) {
    const span = doc.createElement('span');
    span.className = CHIP_KIND;
    span.textContent = kind;
    link.append(span);
  }
  link.append(content);
  const lines = linesText(ref);
  if (lines !== undefined) {
    const span = doc.createElement('span');
    span.className = CHIP_LINES;
    span.textContent = lines;
    link.append(span);
  }
};

const finishLink = (
  link: HTMLAnchorElement,
  options: MarkdownOptions,
): void => {
  const href = link.getAttribute('href');
  const parsed = href === null ? undefined : parseTarget(href);
  if (parsed?.ok === true) {
    makeChip(link, parsed.value, options);
    return;
  }
  if (href !== null && isExternalLink(href)) {
    link.className = EXTERNAL;
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
    const arrow = iconElement(
      link.ownerDocument,
      'open-tab',
      'ml-0.5 inline size-3.5 align-[-2px] text-mist',
    );
    link.append(arrow);
    return;
  }
  unwrap(link);
};

const finishImage = (
  image: HTMLImageElement,
  options: MarkdownOptions,
): void => {
  const src = image.getAttribute('src') ?? '';
  const parsed = src.startsWith('asset:') ? parseReference(src) : undefined;
  if (
    options.assetUrl === undefined ||
    parsed?.ok !== true ||
    parsed.value.kind !== 'asset'
  ) {
    image.replaceWith(image.ownerDocument.createTextNode(image.alt));
    return;
  }
  image.setAttribute('src', options.assetUrl(parsed.value.path));
  image.setAttribute('loading', 'lazy');
  viewLarge(image, image.alt.trim() || parsed.value.path);
};

/**
 * Puts an image in a figure frame with its "View large" button (DESIGN.md "Figures"): a real button, marked as the
 * app's own part (`data-cb-ui`, never a comment target), which the app's one document listener opens
 * (`figure/figure.ts`). Built here, after sanitizing, from our own strings only.
 */
const viewLarge = (image: HTMLImageElement, label: string): void => {
  const doc = image.ownerDocument;
  const frame = doc.createElement('span');
  frame.className = 'group/figure relative block w-fit max-w-full';
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = VIEW_LARGE_CLASSES;
  button.setAttribute(VIEW_LARGE_ATTR, '');
  button.setAttribute(UI_ATTR_NAME, 'view-large');
  button.setAttribute('aria-label', `View large: ${label}`);
  button.setAttribute('title', 'View large');
  button.append(iconElement(doc, 'view-large', 'size-4'));
  image.replaceWith(frame);
  frame.append(image, button);
};

const finishCheckbox = (input: HTMLInputElement): void => {
  if (input.getAttribute('type') !== 'checkbox') {
    input.remove();
    return;
  }
  input.setAttribute('disabled', '');
};

/** Gives each element its utility classes (code inside `pre` stays plain). */
const style = (root: DocumentFragment): void => {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (element.namespaceURI === SVG_NS) continue;
    const tag = element.tagName.toLowerCase();
    if (tag === 'a') continue;
    if (tag === 'code' && element.parentElement?.tagName === 'PRE') continue;
    if (tag === 'code' && element.closest('a[data-ref]') !== null) continue;
    const classes = PROSE[tag];
    if (classes !== undefined) element.setAttribute('class', classes);
  }
};

/** An option's marker at the start of a list item's text: `( )`, `(*)`, or the wrong `(x)` (D4, D5). */
const OPTION_START = /^\((?: |\*|[xX])\)(?=\s|$)/;

const childItems = (list: Element): readonly HTMLLIElement[] =>
  Array.from(list.children).filter(
    (child): child is HTMLLIElement => child.tagName === 'LI',
  );

/** Whether an element is an option list as the DOM shows it: a `<ul>` whose every item starts with `( )` or `(*)`. */
const isOptionList = (element: Element): boolean => {
  if (element.tagName !== 'UL') return false;
  const items = childItems(element);
  return (
    items.length > 0 &&
    items.every(
      (li) =>
        li.querySelector(':scope > input, :scope > p > input') === null &&
        OPTION_START.test((li.textContent ?? '').trimStart()),
    )
  );
};

/** The options of an option list read from the DOM (when the format's reading does not have them). */
const optionsOfList = (list: Element): readonly Option[] =>
  childItems(list).map((li) => {
    const text = (li.textContent ?? '').trim();
    const marker = OPTION_START.exec(text)?.[0] ?? '';
    const label = text.slice(marker.length).trim();
    return {
      id: slug(label),
      label,
      ...(marker.includes('*') ? { recommended: true } : {}),
    };
  });

const decisionSlot = (
  doc: Document,
  target: string,
  options: readonly Option[],
): HTMLElement => {
  const slot = doc.createElement('div');
  slot.setAttribute(DECISION_ATTR, target);
  slot.setAttribute(OPTIONS_ATTR, JSON.stringify(options));
  slot.setAttribute('data-cb-ui', 'decision');
  return slot;
};

/**
 * Numbers the `<li>`s of a rendered text by D2 (top-level items in document order through the whole text, a
 * quote's lists too; nested ones by their parent; option lists never) and gives each `data-cb-target`; then puts a
 * decision slot in place of every option list (D6).
 */
const markItems = (
  root: DocumentFragment,
  source: string,
  target: string,
  options: MarkdownOptions,
): void => {
  const paths = new Map<Element, readonly number[]>();
  const offset = options.itemOffset ?? 0;
  /** The item's path in the target: its path in this text, with its first number replaced. */
  const inTarget = ([
    first = 0,
    ...rest
  ]: readonly number[]): readonly number[] => {
    if (options.itemPaths === undefined) return [first + offset, ...rest];
    const start = options.itemPaths[first - 1];
    return start === undefined ? [] : [...start, ...rest];
  };
  const walk = (
    node: Element | DocumentFragment,
    path: readonly number[],
    counter: { n: number },
  ): void => {
    for (const child of Array.from(node.children)) {
      if (child.tagName === 'UL' || child.tagName === 'OL') {
        if (isOptionList(child) || path.length >= MAX_ITEM_DEPTH) continue;
        for (const li of childItems(child)) {
          counter.n++;
          const own = [...path, counter.n];
          paths.set(li, own);
          const inside = inTarget(own);
          if (inside.length > 0 && inside.length <= MAX_ITEM_DEPTH)
            li.setAttribute(
              TARGET_ATTR_NAME,
              `${target}~${itemNumber(inside)}`,
            );
          walk(li, own, { n: 0 });
        }
      } else if (child.tagName === 'BLOCKQUOTE') walk(child, path, counter);
    }
  };
  walk(root, [], { n: 0 });
  const lists = Array.from(root.querySelectorAll('ul')).filter(isOptionList);
  if (lists.length === 0) return;
  let read: MarkdownItems | undefined;
  const items = (): MarkdownItems => (read ??= listItems(source));
  const doc = root.ownerDocument;
  for (const list of lists) {
    if (!root.contains(list)) continue;
    const owner = list.parentElement?.closest('li') ?? null;
    const path = owner === null ? undefined : paths.get(owner);
    if (owner !== null && path === undefined) continue;
    const known =
      path === undefined
        ? items().options
        : itemAt(items().items, path)?.options;
    const ref =
      owner === null
        ? target
        : (owner.getAttribute(TARGET_ATTR_NAME) ?? target);
    list.replaceWith(decisionSlot(doc, ref, known ?? optionsOfList(list)));
  }
};

/**
 * Numbers the `<tr>`s of every `<tbody>` in document order, as the format's `tableRows` does (header rows are none),
 * and gives each `data-cb-target`. Runs after {@link markItems}, which takes the option lists out: they hold no
 * rows. Should the DOM and the format not count the same, no row is a target rather than a wrong one.
 */
const markRows = (
  root: DocumentFragment,
  source: string,
  target: string,
  { rowOffset = 0, rowCount = Infinity }: MarkdownOptions,
): void => {
  const rows = Array.from(root.querySelectorAll('tbody > tr'));
  if (rows.length === 0 || rows.length !== tableRows(source).length) return;
  rows.forEach((row, i) => {
    const n = rowOffset + i + 1;
    if (n <= rowCount) row.setAttribute(TARGET_ATTR_NAME, `${target}~r${n}`);
  });
};

const serialize = (fragment: DocumentFragment): string => {
  const holder = fragment.ownerDocument.createElement('div');
  holder.append(fragment);
  return holder.innerHTML;
};

/** DOMPurify answers `null` for input it cannot parse at all (3.5): that renders as nothing. */
const orEmpty = (fragment: DocumentFragment | null): DocumentFragment =>
  fragment ?? document.createDocumentFragment();

/**
 * Renders Markdown to sanitized HTML: no raw HTML, no script, no event attributes; links only to references
 * (as chips with `data-ref`) and to `http(s)`/`mailto` (new tab, `noopener noreferrer`); images only `asset:`.
 * Give the result to {@link trustHtml}.
 */
export const renderMarkdown = (
  source: string,
  options: MarkdownOptions = {},
): string => {
  const raw = options.inline
    ? markdown.parseInline(source, { async: false })
    : markdown.parse(source, { async: false });
  const fragment = orEmpty(
    DOMPurify.sanitize(raw, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOWED_URI_REGEXP: ALLOWED_URI,
      // Attributes that are no URL: DOMPurify would hold their values to the URL rule above.
      ADD_URI_SAFE_ATTR: ['type', 'start', 'align'],
      ALLOW_DATA_ATTR: false,
      RETURN_DOM_FRAGMENT: true,
    }),
  );
  for (const image of Array.from(fragment.querySelectorAll('img')))
    finishImage(image, options);
  for (const input of Array.from(fragment.querySelectorAll('input')))
    finishCheckbox(input);
  style(fragment);
  for (const link of Array.from(fragment.querySelectorAll('a')))
    finishLink(link, options);
  if (options.target !== undefined && options.inline !== true) {
    markItems(fragment, source, options.target, options);
    markRows(fragment, source, options.target, options);
    if (options.decision !== undefined && options.decision.length > 0)
      fragment.append(
        decisionSlot(fragment.ownerDocument, options.target, options.decision),
      );
  }
  return serialize(fragment);
};

/**
 * Sanitizes the SVG Mermaid made (add-web D5): DOMPurify's SVG profile with Mermaid's own `<style>` kept;
 * scripts, `foreignObject`, links and event attributes removed. Answers a fragment to finish before
 * {@link trustSvg}.
 */
export const sanitizeSvg = (svg: string): DocumentFragment =>
  orEmpty(
    DOMPurify.sanitize(svg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['style'],
      FORBID_TAGS: ['foreignObject', 'script', 'a', 'use', 'image'],
      FORBID_ATTR: ['href', 'xlink:href'],
      ALLOW_DATA_ATTR: false,
      // Mermaid's names of a sequence diagram's parts (add-rows-and-diagram-parts D5).
      ADD_ATTR: ['data-et', 'data-id', 'data-from', 'data-to'],
      RETURN_DOM_FRAGMENT: true,
    }),
  );

/** Serializes a fragment from {@link sanitizeSvg} after the caller added its own attributes. */
export const svgMarkup = (fragment: DocumentFragment): string =>
  serialize(fragment);

/** Marks HTML from {@link renderMarkdown} as safe for `[innerHTML]`. Only ever pass this file's output. */
export const trustHtml = (sanitizer: DomSanitizer, html: string): SafeHtml =>
  sanitizer.bypassSecurityTrustHtml(html);

/** Marks an SVG from {@link sanitizeSvg} and {@link svgMarkup} as safe for `[innerHTML]`. */
export const trustSvg = (sanitizer: DomSanitizer, svg: string): SafeHtml =>
  sanitizer.bypassSecurityTrustHtml(svg);
