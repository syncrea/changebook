import type { DiagramNode } from './mermaid.js';

/** Reads the boxes of one kind of diagram from its lines after the first, comment lines left out. */
export type BoxReader = (lines: readonly string[]) => readonly DiagramNode[];

const unquote = (text: string): string =>
  text
    .trim()
    .replace(/^"(.*)"$/, '$1')
    .trim();

/** Boxes by id in the order they first appear; a label given later replaces the bare id. */
const collector = (): {
  readonly add: (id: string, label?: string) => void;
  readonly boxes: () => readonly DiagramNode[];
} => {
  const labels = new Map<string, string>();
  return {
    add: (id, label) => {
      if (id === '') return;
      if (label !== undefined && label !== '') {
        if ((labels.get(id) ?? id) === id) labels.set(id, label);
      } else if (!labels.has(id)) labels.set(id, id);
    },
    boxes: () => [...labels].map(([id, label]) => ({ id, label })),
  };
};

const ER_NAME = '"[^"]+"|[^\\s:{["]+';
const ER_CARDINALITY =
  'one or zero|one or more|one or many|zero or one|zero or more|zero or many|only one|many\\(0\\)|many\\(1\\)|many|one|1\\+|0\\+|1|\\|o|\\}o|\\}\\||\\|\\||o\\||o\\{|\\|\\{|u';
const ER_RELATION = new RegExp(
  `^(${ER_NAME})\\s*(?:${ER_CARDINALITY})\\s*(?:--|\\.\\.|\\.-|-\\.|optionally to|to)\\s*(?:${ER_CARDINALITY})\\s*(${ER_NAME})\\s*(?::.*)?$`,
  'i',
);
const ER_ENTITY = new RegExp(
  `^(${ER_NAME})\\s*(?:\\[\\s*("[^"]*"|[^\\]]*)\\s*\\])?\\s*(\\{.*)?$`,
);
const ER_OTHER =
  /^(?:(?:style|class|classDef|subgraph|end)\b|acc(?:Title|Descr)\s*[:{]|direction\s+(?:TB|BT|RL|LR)\b)/i;

/** The entities of an ER diagram, declared (`p[Person] { … }`) or only named in a relation. */
const readEntities: BoxReader = (lines) => {
  const { add, boxes } = collector();
  let inside = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (inside) {
      inside = !line.includes('}');
      continue;
    }
    if (line === '') continue;
    if (ER_OTHER.test(line)) {
      inside = /^accDescr\s*\{[^}]*$/i.test(line);
      continue;
    }
    const code = line.replace(/:::[\w,-]+/g, '');
    const relation = ER_RELATION.exec(code);
    if (relation !== null) {
      add(unquote(relation[1] ?? ''));
      add(unquote(relation[2] ?? ''));
      continue;
    }
    const entity = ER_ENTITY.exec(code);
    if (entity === null) continue;
    add(unquote(entity[1] ?? ''), unquote(entity[2] ?? ''));
    inside = entity[3] !== undefined && !entity[3].includes('}');
  }
  return boxes();
};

const C4_BOX =
  /^\s*(?:Person|(?:System|Container|Component)(?:Db|Queue)?)(?:_Ext)?\s*\(\s*("[^"]*"|[^,)"]+)\s*(?:,\s*("[^"]*"|[^,)"]+))?/;

/** The people, systems, containers and components of a C4 diagram; its boundaries and nodes have no id in the SVG. */
const readC4: BoxReader = (lines) => {
  const { add, boxes } = collector();
  for (const line of lines) {
    const box = C4_BOX.exec(line);
    if (box !== null) add(unquote(box[1] ?? ''), unquote(box[2] ?? ''));
  }
  return boxes();
};

const SERVICE =
  /^\s*service\s+(\w[\w-]*)\s*(?:\([^)]*\)|"[^"]*")?\s*(?:\[([^\]]*)\])?/;

/** The services of an architecture diagram; its groups and junctions have no id in the SVG. */
const readServices: BoxReader = (lines) => {
  const { add, boxes } = collector();
  for (const line of lines) {
    const service = SERVICE.exec(line);
    if (service !== null) add(service[1] ?? '', unquote(service[2] ?? ''));
  }
  return boxes();
};

const REQUIREMENT =
  /^\s*(?:(?:functional|interface|performance|physical)?requirement|designConstraint|element)\s+("[^"]+"|[^:,{<>=-]+)(?::::[^{]*)?\{(.*)$/i;

/** The requirements and elements of a requirement diagram, by their name. */
const readRequirements: BoxReader = (lines) => {
  const { add, boxes } = collector();
  let inside = false;
  for (const line of lines) {
    if (inside) {
      inside = !line.includes('}');
      continue;
    }
    const requirement = REQUIREMENT.exec(line);
    if (requirement === null) continue;
    add(unquote(requirement[1] ?? ''));
    inside = !(requirement[2] ?? '').includes('}');
  }
  return boxes();
};

const CARD = /^([^([){}@]*)(?:[([{)]+-?(.*?)-?[)\]}(]+)?\s*$/;

/** The columns and cards of a kanban board: an id before the brackets, else the words themselves are the id. */
const readCards: BoxReader = (lines) => {
  const { add, boxes } = collector();
  let inside = false;
  for (const raw of lines) {
    if (inside) {
      inside = !raw.includes('}');
      continue;
    }
    const metadata = raw.indexOf('@{');
    inside = metadata !== -1 && !raw.slice(metadata).includes('}');
    const line = (metadata === -1 ? raw : raw.slice(0, metadata)).trim();
    if (line === '' || line.startsWith('::')) continue;
    const card = CARD.exec(line);
    if (card === null) continue;
    const label = card[2] === undefined ? undefined : unquote(card[2]);
    const id = (card[1] ?? '').trim();
    add(id === '' ? (label ?? '') : id, label);
  }
  return boxes();
};

const BLOCK_OTHER =
  /^\s*(?:columns\s|style\s|class\s|classDef\s|linkStyle\s|title\s|acc(?:Title|Descr)\s*[:{])/;
const BLOCK_EDGE =
  /(?:(?<=\s)[xo<])?(?:--+|==+|-?\.+-|~~~+)[-=xo>]?(?=\s|$|\uE000)/g;
const BLOCK_BOX =
  /([^\s()[\]{}<>:=\-|\\/\uE000\uE001]+)(?:[[({<>|\\/-]+\s*\uE000(\d+)\uE001\S*)?/g;

/** The blocks of a block diagram, composite blocks with an id included; `space` is no block. */
const readBlocks: BoxReader = (lines) => {
  const { add, boxes } = collector();
  for (const line of lines) {
    if (BLOCK_OTHER.test(line)) continue;
    const strings: string[] = [];
    const code = line
      .replace(/"([^"]*)"/g, (_, text: string) => {
        strings.push(text);
        return `\uE000${strings.length - 1}\uE001`;
      })
      .replace(/\]>\s*\([^)]*\)/g, ']')
      .replace(BLOCK_EDGE, ' ')
      .replace(/(^|\s)block:/g, '$1')
      .replace(/(^|\s)space:\d+/g, '$1')
      .replace(/:\d+/g, ' ')
      .replace(/(^|\s)\uE000\d+\uE001/g, '$1');
    for (const box of code.matchAll(BLOCK_BOX)) {
      const id = box[1] ?? '';
      if (!['block', 'end', 'space'].includes(id))
        add(id, box[2] === undefined ? undefined : strings[Number(box[2])]);
    }
  }
  return boxes();
};

/**
 * The readers of the kinds of diagrams whose boxes carry their own name in Mermaid's SVG but cannot hold `click`
 * links (add-rows-and-diagram-parts D3), by the diagram's type.
 */
export const BOX_READERS: Readonly<Record<string, BoxReader>> = {
  erDiagram: readEntities,
  C4Context: readC4,
  C4Container: readC4,
  C4Component: readC4,
  C4Dynamic: readC4,
  C4Deployment: readC4,
  'architecture-beta': readServices,
  requirementDiagram: readRequirements,
  kanban: readCards,
  block: readBlocks,
  'block-beta': readBlocks,
};
