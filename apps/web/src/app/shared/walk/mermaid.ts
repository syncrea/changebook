import { SEQUENCE_DIAGRAM, type Diagram } from '@changebook/format';

import { sanitizeSvg, svgMarkup } from '../render-markdown';
import {
  findNodes,
  markSequence,
  nodeTarget,
  removeNames,
} from './diagram-parts';

/** A diagram rendered: the finished SVG markup, or why Mermaid refused it. */
export type DiagramRender =
  | { readonly ok: true; readonly svg: string }
  | { readonly ok: false; readonly error: string };

/** What the web adds to a diagram's parts (add-web D5, add-rows-and-diagram-parts D5). */
export interface DiagramMarks {
  /** The block's reference, `walk:<step>/<n>`; a box's target is `<place>/<id>`, a message's `<place>~m<n>`. */
  readonly place: string;
  /** The linked nodes: node id → canonical reference. */
  readonly links: Readonly<Record<string, string>>;
}

/** Removes `%%{ … }%%` directives (the format drops them already; this holds for any source). */
export const stripDirectives = (source: string): string =>
  source.replace(/%%\{[\s\S]*?\}%%/g, '');

/** The node's label as drawn (its text), or its id. */
const labelOf = (group: Element, id: string): string => {
  // A label that wraps is drawn in rows, with no space between them.
  const rows = Array.from(group.querySelectorAll('.text-outer-tspan'));
  const text =
    rows.length > 0
      ? rows.map((row) => row.textContent ?? '').join(' ')
      : (group.textContent ?? '');
  return text.replace(/\s+/g, ' ').trim() || id;
};

/** Marks the boxes of a diagram that is no sequence diagram, and makes the linked ones links. */
const markBoxes = (
  root: ParentNode,
  diagram: Diagram,
  marks: DiagramMarks,
): void => {
  for (const [id, group] of findNodes(root, diagram)) {
    group.setAttribute('data-cb-target', nodeTarget(marks.place, id));
    // The other kinds draw more than the name (an entity's columns): their label comes from the index.
    if (!diagram.linkable) continue;
    const label = labelOf(group, id);
    group.setAttribute('data-cb-label', `Node '${label}'`);
    const ref = marks.links[id];
    if (ref === undefined) continue;
    group.classList.add('cb-link');
    group.setAttribute('data-ref', ref);
    group.setAttribute('role', 'link');
    group.setAttribute('tabindex', '0');
    group.setAttribute('aria-label', `${label}, opens ${ref}`);
  }
};

/** On phones a sequence diagram is never drawn below this part of its own size (D10); it scrolls sideways instead. */
const SMALLEST_SCALE = 0.75;

/** Tells styles.css the smallest width of a sequence diagram on phones. */
const setSmallestWidth = (svg: SVGElement): void => {
  const width = Number(
    (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/)[2],
  );
  if (width > 0)
    svg.style.setProperty(
      '--diagram-min',
      `${Math.ceil(width * SMALLEST_SCALE)}px`,
    );
};

/**
 * Sanitizes Mermaid's SVG and marks its parts as comment targets (`data-cb-target`): the boxes of every commentable
 * kind, and the messages and notes of a sequence diagram (`diagram-parts.ts`). A linked node is a link
 * (`role="link"`, `tabindex="0"`, `aria-label`, `data-ref`), shown by `.cb-link` (underlined label).
 */
export const finishDiagram = (
  svg: string,
  diagram: Diagram,
  marks: DiagramMarks,
): string => {
  const fragment = sanitizeSvg(svg);
  if (diagram.type === SEQUENCE_DIAGRAM) {
    markSequence(fragment, diagram, marks.place);
    const root = fragment.querySelector('svg');
    if (root !== null) setSmallestWidth(root);
  } else markBoxes(fragment, diagram, marks);
  removeNames(fragment);
  // Mermaid marks the SVG `role="graphics-document document"`; its linked nodes stay reachable by keyboard and
  // screen reader (an `img` role would hide them).
  return svgMarkup(fragment);
};

type MermaidApi = (typeof import('mermaid'))['default'];

let loading: Promise<MermaidApi> | undefined;

const token = (styles: CSSStyleDeclaration, name: string): string =>
  styles.getPropertyValue(name).trim();

/** Leaves out tokens the page does not define (Mermaid refuses an empty colour). */
const withoutEmpty = (
  values: Readonly<Record<string, string>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== ''),
  );

/** Loads Mermaid (its own chunk) and sets it up once: strict, no HTML labels, the tokens' colours. */
const loadMermaid = (): Promise<MermaidApi> => {
  loading ??= import('mermaid').then(({ default: mermaid }) => {
    const styles = getComputedStyle(document.documentElement);
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      maxTextSize: 50000,
      flowchart: {
        htmlLabels: false,
        curve: 'basis',
        padding: 12,
        nodeSpacing: 22,
        rankSpacing: 46,
      },
      theme: 'base',
      themeVariables: withoutEmpty({
        fontFamily: token(styles, '--font-sans'),
        fontSize: '14px',
        primaryColor: token(styles, '--color-paper'),
        primaryBorderColor: token(styles, '--color-figure-edge'),
        primaryTextColor: token(styles, '--color-ink'),
        lineColor: token(styles, '--color-figure-line'),
        secondaryColor: token(styles, '--color-wash'),
        tertiaryColor: token(styles, '--color-inset'),
        edgeLabelBackground: token(styles, '--color-paper'),
        clusterBkg: token(styles, '--color-wash'),
      }),
    });
    return mermaid;
  });
  return loading;
};

let renders = 0;

/** Renders a diagram with Mermaid and finishes its SVG; a source Mermaid refuses answers its error. */
export const renderDiagram = async (
  diagram: Diagram,
  marks: DiagramMarks,
): Promise<DiagramRender> => {
  const mermaid = await loadMermaid();
  renders += 1;
  const id = `cb-diagram-${renders}`;
  try {
    const { svg } = await mermaid.render(id, stripDirectives(diagram.source));
    return { ok: true, svg: finishDiagram(svg, diagram, marks) };
  } catch (error: unknown) {
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
