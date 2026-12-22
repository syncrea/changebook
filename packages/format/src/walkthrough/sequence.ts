import type { DiagramNode } from './mermaid.js';

/** A message of a sequence diagram (add-rows-and-diagram-parts D4). */
export interface DiagramMessage {
  /** Its number in the diagram, from 1, in source order: `~m<n>`. */
  readonly n: number;
  /** The ids of the participants it goes from and to; the same one for a message to oneself. */
  readonly from: string;
  readonly to: string;
  /** Its words as a reader sees them; `''` when it has none. */
  readonly text: string;
  /** The 0-based line within the diagram's source. */
  readonly offset: number;
}

/** A note of a sequence diagram. */
export interface DiagramNote {
  /** Its number in the diagram, from 1, in source order: `~n<n>`. */
  readonly n: number;
  /** The ids of the participants it stands over or beside. */
  readonly over: readonly string[];
  readonly text: string;
  /** The 0-based line within the diagram's source. */
  readonly offset: number;
}

/** What a sequence diagram holds that can be commented on. */
export interface SequenceParts {
  readonly participants: readonly DiagramNode[];
  readonly messages: readonly DiagramMessage[];
  readonly notes: readonly DiagramNote[];
}

/** A line of a diagram's source and its 0-based line there. */
export interface SourceLine {
  readonly line: string;
  readonly offset: number;
}

/** Every arrow of Mermaid 12.2.0; where two start at the same place, the longer one counts. */
const ARROWS = [
  '<<-->>',
  '<<->>',
  '-->>',
  '->>',
  '-->',
  '->',
  '--x',
  '-x',
  '--)',
  '-)',
  '--|\\',
  '--|/',
  '--\\\\',
  '--//',
  '/|--',
  '\\|--',
  '//--',
  '\\\\--',
  '-|\\',
  '-|/',
  '-\\\\',
  '-//',
  '/|-',
  '\\|-',
  '//-',
  '\\\\-',
] as const;

/** Statements that are neither a participant, a message nor a note, as Mermaid's lexer tells them. */
const OTHER_STATEMENT =
  /^(?:(?:loop|rect|opt|alt|else|par|par_over|and|critical|option|break|end|box|activate|deactivate|destroy|autonumber)\b|(?:links?|properties|details)(?=[ \t]+[^/\\+()<>:\n,;\s-])|title:?\s)/i;
const ACCESSIBLE_TEXT = /^acc(?:Title|Descr)\s*:/i;
const ACCESSIBLE_BLOCK = /^accDescr\s*\{/i;
const PARTICIPANT = /^(?:create\s+)?(?:participant|actor)\b\s*(.*)$/is;
/** An alias follows an id without spaces: `Le Client as Mr Client` is one long id. */
const ALIASED = /^([^\s@]+?\s*(?:@\{.*\})?)\s+as\s+(.*)$/is;
const CONFIGURED = /^(.*?)\s*@\{(.*)\}\s*$/s;
const CONFIG_ALIAS = /["']?\balias["']?\s*:\s*(?:"([^"]*)"|'([^']*)')/;
const NOTE = /^note\s+(?:left of|right of|over)\s+([^:]+):(.*)$/is;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
};

/** `#35;` and `#lt;` as Mermaid's entity codes, kept away from the reading of `#` and `;`. */
const hideEntities = (line: string): string =>
  line.replace(/#(\w+);/g, '\uE000$1\uE001');

const showEntities = (text: string): string =>
  text.replace(/\uE000(\w+)\uE001/g, (_, code: string) => {
    const point = /^\d+$/.test(code) ? Number(code) : undefined;
    return point === undefined
      ? (ENTITIES[code] ?? `#${code};`)
      : point <= 0x10ffff
        ? String.fromCodePoint(point)
        : '\uFFFD';
  });

/** Words as they are drawn: without `wrap:`, `<br/>` as a space, entity codes decoded. */
const words = (raw: string): string =>
  showEntities(
    raw
      .trim()
      .replace(/^:?(?:no)?wrap:/, '')
      .replace(/<br\s*\/?>/gi, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();

/** The statements of the source: one per line, more with `;`, up to a comment; a `@{ … }` over several lines is one. */
const statementsOf = (lines: readonly SourceLine[]): readonly SourceLine[] => {
  const statements: SourceLine[] = [];
  let inDescription = false;
  let open: SourceLine | undefined;
  for (const { line, offset } of lines) {
    if (inDescription) {
      inDescription = !line.includes('}');
      continue;
    }
    const whole: SourceLine =
      open === undefined
        ? { line, offset }
        : { line: `${open.line} ${line}`, offset: open.offset };
    if (/@\{[^}]*$/.test(whole.line)) {
      open = whole;
      continue;
    }
    open = undefined;
    const code = hideEntities(whole.line)
      .replace(/^\s*%.*$/, '')
      .replace(/#.*$/, '');
    for (const part of code.split(';')) {
      const statement = part.trim();
      if (ACCESSIBLE_BLOCK.test(statement)) {
        inDescription = !code.includes('}');
        break;
      }
      if (ACCESSIBLE_TEXT.test(statement)) break;
      if (statement !== '')
        statements.push({ line: statement, offset: whole.offset });
    }
  }
  return statements;
};

const readParticipant = (
  declared: string,
): { readonly id: string; readonly label?: string } => {
  const aliased = ALIASED.exec(declared);
  const head = aliased?.[1] ?? declared;
  const configured = CONFIGURED.exec(head);
  const inConfig = CONFIG_ALIAS.exec(configured?.[2] ?? '');
  const label = aliased?.[2] ?? inConfig?.[1] ?? inConfig?.[2];
  return {
    id: showEntities((configured?.[1] ?? head).trim()),
    ...(label === undefined ? {} : { label: words(label) }),
  };
};

/** Reads `A->>+B` (what stands before a message's colon): who sends it to whom. */
const readEnds = (
  head: string,
): { readonly from: string; readonly to: string } | undefined => {
  let at = -1;
  let arrow = '';
  for (const candidate of ARROWS) {
    const found = head.indexOf(candidate, 1);
    if (
      found !== -1 &&
      (at === -1 ||
        found < at ||
        (found === at && candidate.length > arrow.length))
    ) {
      at = found;
      arrow = candidate;
    }
  }
  if (at === -1) return undefined;
  // `()` marks a connection to the lifeline, `+` and `-` start and end an activation.
  const from = head
    .slice(0, at)
    .replace(/\(\)\s*$/, '')
    .trim();
  const to = head
    .slice(at + arrow.length)
    .replace(/^\s*(?:\(\)|[+-])\s*/, '')
    .trim();
  return from === '' || to === ''
    ? undefined
    : { from: showEntities(from), to: showEntities(to) };
};

/**
 * Reads the participants, messages and notes of a sequence diagram as Mermaid 12.2.0 does (D4), without running it:
 * `DIAGRAM_FIXTURE` holds what both must agree on. The first line is the `sequenceDiagram` line. A participant that
 * is never declared exists from its first message or note on.
 */
export const readSequence = (lines: readonly SourceLine[]): SequenceParts => {
  const labels = new Map<string, string>();
  const messages: DiagramMessage[] = [];
  const notes: DiagramNote[] = [];
  const mention = (id: string): void => {
    if (!labels.has(id)) labels.set(id, id);
  };
  const body = lines.map(({ line, offset }, i) => ({
    line: i === 0 ? line.replace(/^\s*sequenceDiagram\b/, '') : line,
    offset,
  }));
  for (const { line, offset } of statementsOf(body)) {
    const declared = PARTICIPANT.exec(line)?.[1];
    if (declared !== undefined) {
      const { id, label } = readParticipant(declared.trim());
      if (id === '') continue;
      if (label === undefined) mention(id);
      else labels.set(id, label);
      continue;
    }
    const note = NOTE.exec(line);
    if (note !== null) {
      const over = (note[1] ?? '')
        .split(',')
        .map((id) => showEntities(id.trim()));
      over.forEach(mention);
      notes.push({
        n: notes.length + 1,
        over,
        text: words(note[2] ?? ''),
        offset,
      });
      continue;
    }
    const colon = line.indexOf(':');
    if (colon === -1 || OTHER_STATEMENT.test(line)) continue;
    const ends = readEnds(line.slice(0, colon));
    if (ends === undefined) continue;
    mention(ends.from);
    mention(ends.to);
    messages.push({
      n: messages.length + 1,
      ...ends,
      text: words(line.slice(colon + 1)),
      offset,
    });
  }
  return {
    participants: [...labels].map(([id, label]) => ({ id, label })),
    messages,
    notes,
  };
};
