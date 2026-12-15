import type { Diagram } from '@changebook/format';

import { sanitizeSvg, svgMarkup } from '../render-markdown';

/** A diagram rendered: the finished SVG markup, or why Mermaid refused it. */
export type DiagramRender =
  | { readonly ok: true; readonly svg: string }
  | { readonly ok: false; readonly error: string };

/** What the web adds to a diagram's nodes (add-web D5). */
export interface DiagramMarks {
  /** The block's reference, `walk:<step>/<n>`; each node's target is `<place>/<node>`. */
  readonly place: string;
  /** The linked nodes: node id → canonical reference. */
  readonly links: Readonly<Record<string, string>>;
}

/** Removes `%%{ … }%%` directives (the format drops them already; this holds for any source). */
export const stripDirectives = (source: string): string =>
  source.replace(/%%\{[\s\S]*?\}%%/g, '');

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * How Mermaid names a node's group per diagram type (Mermaid 12.2, pinned; `mermaid.spec.ts` renders the
 * example's diagrams and fails when an update changes these).
 */
const nodePattern = (type: string, id: string): RegExp | undefined => {
  const name = escapeRegExp(id);
  switch (type) {
    case 'flowchart':
    case 'graph':
      return new RegExp(`(?:^|-)flowchart-${name}-\\d+$`);
    case 'classDiagram':
      return new RegExp(`(?:^|-)classId-${name}-\\d+$`);
    case 'stateDiagram':
    case 'stateDiagram-v2':
      return new RegExp(`(?:^|-)state-${name}-\\d+$`);
    default:
      return undefined;
  }
};

/** Finds the SVG group of each node of a diagram by its id: node id → element. */
export const findNodes = (
  root: ParentNode,
  diagram: Diagram,
): ReadonlyMap<string, Element> => {
  const found = new Map<string, Element>();
  if (!diagram.linkable) return found;
  const groups = Array.from(root.querySelectorAll('g[id]'));
  for (const node of diagram.nodes) {
    const pattern = nodePattern(diagram.type, node.id);
    const group = groups.find((g) => pattern?.test(g.id) === true);
    if (group !== undefined) found.set(node.id, group);
  }
  return found;
};

/** The node's label as drawn (its text), or its id. */
const labelOf = (group: Element, id: string): string =>
  group.textContent?.replace(/\s+/g, ' ').trim() || id;

/**
 * Sanitizes Mermaid's SVG and marks its nodes: every node is a comment target (`data-cb-target`), a linked node
 * is a link (`role="link"`, `tabindex="0"`, `aria-label`, `data-ref`), shown by `.cb-link` (underlined label).
 */
export const finishDiagram = (
  svg: string,
  diagram: Diagram,
  marks: DiagramMarks,
): string => {
  const fragment = sanitizeSvg(svg);
  for (const [id, group] of findNodes(fragment, diagram)) {
    const label = labelOf(group, id);
    group.setAttribute('data-cb-target', `${marks.place}/${id}`);
    group.setAttribute('data-cb-label', `Node '${label}'`);
    const ref = marks.links[id];
    if (ref === undefined) continue;
    group.classList.add('cb-link');
    group.setAttribute('data-ref', ref);
    group.setAttribute('role', 'link');
    group.setAttribute('tabindex', '0');
    group.setAttribute('aria-label', `${label}, opens ${ref}`);
  }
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
