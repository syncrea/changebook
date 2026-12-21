import { BOX_READERS } from './boxes.js';
import {
  readSequence,
  type DiagramMessage,
  type DiagramNote,
} from './sequence.js';

/** A `click` line that links a node to a reference (add-bundle-format D9). */
export interface DiagramClick {
  readonly node: string;
  readonly ref: string;
  readonly tooltip?: string;
  /** The 0-based line within the diagram's source. */
  readonly offset: number;
}

/** A box of a diagram (a node, participant, entity, …), with its label (its id when it has none). */
export interface DiagramNode {
  readonly id: string;
  readonly label: string;
}

/** A node id Mermaid reads as one of its keywords, so the diagram does not parse. */
export interface ReservedId {
  readonly id: string;
  /** The keyword it collides with. */
  readonly keyword: string;
  /** The 0-based line within the diagram's source. */
  readonly offset: number;
}

/** A Mermaid diagram as the format sees it, without running Mermaid. */
export interface Diagram {
  /** The diagram type: the first word of its first line (`flowchart`, `sequenceDiagram`, …). */
  readonly type: string;
  /** Whether `click` lines can link this type's nodes. */
  readonly linkable: boolean;
  /** Whether the parts of this type are places for comments: Mermaid's SVG names them (add-rows-and-diagram-parts D3). */
  readonly commentable: boolean;
  /** The source without `click` lines and without `%%{ … }%%` directives: what the web hands to Mermaid. */
  readonly source: string;
  /** Per line of `source`, the 0-based line of the original source it comes from. */
  readonly sourceLines: readonly number[];
  /**
   * Its boxes: `walk:<step>/<block>/<id>`. For a type that is not {@link commentable} what a light scan makes of the
   * source, which may be no boxes at all.
   */
  readonly nodes: readonly DiagramNode[];
  /** The messages of a sequence diagram, in source order; none for every other type. */
  readonly messages: readonly DiagramMessage[];
  /** The notes of a sequence diagram, in source order; none for every other type. */
  readonly notes: readonly DiagramNote[];
  readonly clicks: readonly DiagramClick[];
  /** `click` lines that name a callback (refused), as 0-based line offsets. */
  readonly callbacks: readonly number[];
  /** `click` lines the format cannot read, as 0-based line offsets. */
  readonly badClicks: readonly number[];
  /** Node ids Mermaid takes for keywords (flowcharts only), in the order they appear. */
  readonly reservedIds: readonly ReservedId[];
  /** Lines holding a `%%{ … }%%` directive, as 0-based line offsets. */
  readonly directives: readonly number[];
  /** The length of the original source in characters. */
  readonly chars: number;
}

/** Diagram types whose nodes Mermaid lets `click` lines link. */
export const LINKABLE_DIAGRAMS: readonly string[] = [
  'flowchart',
  'graph',
  'classDiagram',
  'stateDiagram',
  'stateDiagram-v2',
];

/** The diagram type with messages and notes. */
export const SEQUENCE_DIAGRAM = 'sequenceDiagram';

/** Diagram types whose parts are places for comments: Mermaid's SVG names them (add-rows-and-diagram-parts D3). */
export const COMMENTABLE_DIAGRAMS: readonly string[] = [
  ...LINKABLE_DIAGRAMS,
  SEQUENCE_DIAGRAM,
  ...Object.keys(BOX_READERS),
];

/** What a box of a diagram is called: `participant` in a sequence diagram, `entity` in an ER diagram, else `node`. */
export const boxWord = (type: string): 'participant' | 'entity' | 'node' =>
  type === SEQUENCE_DIAGRAM
    ? 'participant'
    : type === 'erDiagram'
      ? 'entity'
      : 'node';

/** A message with both ends as they are drawn: `login page → API: signature` (a comment's snapshot, D4). */
export const messageText = (
  diagram: Pick<Diagram, 'nodes'>,
  message: Pick<DiagramMessage, 'from' | 'to' | 'text'>,
): string => {
  const name = (id: string): string =>
    diagram.nodes.find((node) => node.id === id)?.label ?? id;
  return `${name(message.from)} → ${name(message.to)}${message.text === '' ? '' : `: ${message.text}`}`;
};

/**
 * Words a flowchart (`flowchart`, `graph`) cannot use as a node id, found by rendering
 * `flowchart LR\n  a --> <word>[x]` (and the word as source, bare, after `&`, followed by `-x` or `.x`) for ~70
 * candidate keywords and their case variants with Mermaid 12.2.0, the version `apps/web` pins
 * (`apps/web/src/app/shared/walk/mermaid.spec.ts` renders them again and fails when an update changes this).
 * The match is case-sensitive (`Graph`, `END` parse); a word is refused alone or followed by `-` or `.`
 * (`end-x`, `graph.x`), but not as the start of a longer word (`endpoint`, `graphql`) nor after `x-` (`x-end`).
 * `direction`, `default`, `accTitle`, `accDescr` and the directions (`LR`, `TB`, …) parse as ids.
 */
export const FLOWCHART_RESERVED_IDS: readonly string[] = [
  'graph',
  'flowchart',
  'subgraph',
  'end',
  'style',
  'linkStyle',
  'classDef',
  'class',
  'interpolate',
];

/**
 * Words a flowchart refuses only as a bare id, without a shape: `a --> href` fails, `a --> href[x]` and `href-x`
 * parse (same probe, Mermaid 12.2.0).
 */
export const FLOWCHART_BARE_RESERVED_IDS: readonly string[] = [
  'click',
  'call',
  'href',
];

/** Flowchart lines that start with a statement (`style a …`, `subgraph s`, `end`) rather than a node. */
const FLOWCHART_STATEMENT =
  /^\s*(?:(?:classDef|linkStyle|style|class|click|subgraph|direction)\s+(?![-=.&<~])|acc(?:Title|Descr)\s*[:{]|end\s*;?\s*$)/;
const EDGE_TEXT = /(?:--|==|-\.)\s(.*?)(?:-->|---|==>|===|\.->|-\.-)/g;
const RESERVED = new RegExp(
  `(?<![\\w.])(?<!\\w-)(${FLOWCHART_RESERVED_IDS.join('|')})(?!\\w)|(?<![\\w.])(?<!\\w-)(${FLOWCHART_BARE_RESERVED_IDS.join('|')})(?![\\w.]|-\\w|\\s*[[({>])`,
  'g',
);

/** Finds node ids of a flowchart's line that Mermaid reads as keywords. */
const reservedIdsOf = (line: string, offset: number): ReservedId[] => {
  const code = line.replace(/%%.*$/, '');
  if (FLOWCHART_STATEMENT.test(code)) return [];
  const nodes = code
    .replace(/"[^"]*"/g, ' ')
    .replace(/@\{[^}]*\}/g, ' ')
    .replace(SHAPED_NODE, '$1[] ')
    .replace(/\|[^|]*\|/g, ' ')
    .replace(EDGE_TEXT, ' --> ')
    .replace(/:::[\w-]+/g, ' ');
  return [...nodes.matchAll(RESERVED)].map((match) => {
    const keyword = match[1] ?? match[2] ?? '';
    const rest = /^[\w.-]*/.exec(
      nodes.slice((match.index ?? 0) + keyword.length),
    );
    const id = keyword + (rest?.[0] ?? '').replace(/-+$/, '');
    return { id, keyword, offset };
  });
};

const CLICK = /^\s*click\s+(\S+)\s*(.*)$/;
const QUOTED = /^"([^"]*)"\s*/;
const TARGETS = /^(?:_blank|_self|_parent|_top)\s*$/;
const DIRECTIVE = /%%\{.*?\}%%/;
const KEYWORDS = new Set([
  'flowchart',
  'graph',
  'subgraph',
  'end',
  'style',
  'classDef',
  'class',
  'linkStyle',
  'click',
  'direction',
  'TB',
  'TD',
  'BT',
  'RL',
  'LR',
  'state',
  'note',
  'as',
  'classDiagram',
  'stateDiagram',
  'stateDiagram-v2',
]);
/** A node definition with a shape: `id[label]`, `id(label)`, `id((label))`, `id{label}`, `id>label]`, … */
const SHAPED_NODE =
  /(?<![\w-])([A-Za-z][\w-]*)\s*(\[\[|\[\(|\(\[|\(\(|\{\{|\[\/|\[\\|\[|\(|\{|>)(.*?)(\]\]|\)\]|\]\)|\)\)|\}\}|\/\]|\\\]|\]|\)|\})/g;
const WORD = /(?<![\w-])([A-Za-z][\w]*(?:-(?!-)[\w]+)*)(?![\w])/g;

type ClickLine =
  | { readonly kind: 'link'; readonly click: DiagramClick }
  | { readonly kind: 'callback' }
  | { readonly kind: 'bad' };

const readClick = (line: string, offset: number): ClickLine | undefined => {
  const match = CLICK.exec(line);
  if (match === null) return undefined;
  const node = match[1] ?? '';
  let rest = (match[2] ?? '').replace(/^href\s+/, '');
  if (/^call\s/.test(rest) || /^[A-Za-z_$][\w$]*(\s|$|\()/.test(rest))
    return { kind: 'callback' };
  const ref = QUOTED.exec(rest);
  if (ref === null) return { kind: 'bad' };
  rest = rest.slice(ref[0].length);
  const tooltip = QUOTED.exec(rest);
  if (tooltip !== null) rest = rest.slice(tooltip[0].length);
  if (rest !== '' && !TARGETS.test(rest)) return { kind: 'bad' };
  return {
    kind: 'link',
    click: {
      node,
      ref: ref[1] ?? '',
      ...(tooltip === null ? {} : { tooltip: tooltip[1] ?? '' }),
      offset,
    },
  };
};

const cleanLabel = (label: string): string =>
  label
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .trim();

/** Finds the nodes of a diagram's lines by a light scan: shaped definitions first, then bare ids. */
const scanNodes = (lines: readonly string[]): DiagramNode[] => {
  const nodes = new Map<string, string>();
  for (const line of lines) {
    const code = line.replace(/%%.*$/, '');
    if (/^\s*(classDef|linkStyle|style)\s/.test(code)) continue;
    for (const match of code.matchAll(SHAPED_NODE)) {
      const id = match[1] ?? '';
      if (!KEYWORDS.has(id) && !nodes.has(id))
        nodes.set(id, cleanLabel(match[3] ?? '') || id);
    }
    const withoutLabels = code
      .replace(SHAPED_NODE, '$1')
      .replace(/\|[^|]*\|/g, ' ')
      .replace(/"[^"]*"/g, ' ')
      .replace(/:.*$/, '');
    for (const match of withoutLabels.matchAll(WORD)) {
      const id = match[1] ?? '';
      if (!KEYWORDS.has(id) && !nodes.has(id)) nodes.set(id, id);
    }
  }
  return [...nodes].map(([id, label]) => ({ id, label }));
};

/** Reads a Mermaid diagram's source: its type, boxes, messages, notes, `click` links, callbacks and directives. */
export const parseDiagram = (source: string): Diagram => {
  const lines = source.split('\n');
  const clicks: DiagramClick[] = [];
  const callbacks: number[] = [];
  const badClicks: number[] = [];
  const directives: number[] = [];
  const kept: string[] = [];
  const keptAt: number[] = [];
  const keep = (line: string, offset: number): void => {
    kept.push(line);
    keptAt.push(offset);
  };
  lines.forEach((line, offset) => {
    const click = readClick(line, offset);
    if (click?.kind === 'link') clicks.push(click.click);
    else if (click?.kind === 'callback') callbacks.push(offset);
    else if (click?.kind === 'bad') badClicks.push(offset);
    if (click !== undefined) return;
    if (DIRECTIVE.test(line)) {
      directives.push(offset);
      const rest = line.replace(/%%\{.*?\}%%/g, '');
      if (rest.trim() !== '') keep(rest, offset);
      return;
    }
    keep(line, offset);
  });
  const first =
    kept.find((line) => line.trim() !== '' && !line.trim().startsWith('%%')) ??
    '';
  const type = first.trim().split(/[\s;]+/)[0] ?? '';
  const start = kept.indexOf(first);
  const body = kept.slice(start + 1);
  const withoutDirectives = lines.map((line) =>
    line.replace(/%%\{.*?\}%%/g, ''),
  );
  const header = withoutDirectives.indexOf(first);
  const reservedIds =
    type === 'flowchart' || type === 'graph'
      ? withoutDirectives.flatMap((line, offset) =>
          offset <= header || readClick(line, offset) !== undefined
            ? []
            : reservedIdsOf(line, offset),
        )
      : [];
  const sequence =
    type === SEQUENCE_DIAGRAM
      ? readSequence(
          kept
            .slice(start)
            .map((line, i) => ({ line, offset: keptAt[start + i] ?? 0 })),
        )
      : undefined;
  const boxes = Object.hasOwn(BOX_READERS, type)
    ? BOX_READERS[type]
    : undefined;
  return {
    type,
    linkable: LINKABLE_DIAGRAMS.includes(type),
    commentable: COMMENTABLE_DIAGRAMS.includes(type),
    source: kept.join('\n'),
    sourceLines: keptAt,
    nodes:
      sequence?.participants ??
      boxes?.(body.filter((line) => !/^\s*%%/.test(line))) ??
      scanNodes(body),
    messages: sequence?.messages ?? [],
    notes: sequence?.notes ?? [],
    clicks,
    callbacks,
    badClicks,
    reservedIds,
    directives,
    chars: source.length,
  };
};
