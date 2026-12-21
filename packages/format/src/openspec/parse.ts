import {
  listItems,
  type ListItem,
  type MarkdownItems,
  type Option,
  type OptionIssue,
} from '../markdown/items.js';
import {
  lexLines,
  linksOf,
  plainText,
  type MarkdownLink,
} from '../markdown/lex.js';
import { tableRows, taskRows, type TableRow } from '../markdown/rows.js';
import { designShortAnchor, slug, uniqueSlugs } from '../slug.js';

/** A heading of an OpenSpec document and the text under it, up to the next heading of its depth or higher. */
export interface Section {
  readonly slug: string;
  /** The design's short anchor (`d3` for `D3 Our own tar`). */
  readonly shortAnchor?: string;
  readonly heading: string;
  readonly depth: number;
  readonly line: number;
  /** The heading and the text under it, as a reader sees it. */
  readonly text: string;
  /** The list items of its own body, up to the next heading of any depth (D2). */
  readonly items: readonly ListItem[];
  /** The table rows of the same text. */
  readonly rows: readonly TableRow[];
  /** The options of a top-level option list in its own body: it is a decision. */
  readonly options?: readonly Option[];
}

/** A link in an OpenSpec document, with the place it is made at (the reference of its section). */
export interface DocLink extends MarkdownLink {
  readonly place: string;
  readonly file: string;
}

/** A task of `tasks.md`. */
export interface Task {
  readonly number: string;
  readonly text: string;
  readonly done: boolean;
  readonly line: number;
  /** The list items nested under it. */
  readonly items: readonly ListItem[];
  /** The table rows of the same text. */
  readonly rows: readonly TableRow[];
  readonly options?: readonly Option[];
}

/** `proposal.md`, `design.md` or `tasks.md`. */
export interface OpenSpecDoc {
  readonly name: 'proposal' | 'design' | 'tasks';
  readonly file: string;
  readonly sections: readonly Section[];
  readonly links: readonly DocLink[];
  /** The whole document, as written. */
  readonly source: string;
  /** The list items of the text before its first heading. */
  readonly items: readonly ListItem[];
  /** The table rows of the same text. */
  readonly rows: readonly TableRow[];
  readonly options?: readonly Option[];
  /** What is wrong with its option lists (the checks report them). */
  readonly optionIssues: readonly OptionIssue[];
}

/** The operation a delta spec applies to a requirement. */
export type DeltaOperation = 'added' | 'modified' | 'removed' | 'renamed';

/** A scenario of a requirement. */
export interface Scenario {
  readonly slug: string;
  readonly name: string;
  readonly line: number;
  readonly text: string;
  /** Its steps (`- **WHEN** …`) and any other items of its body; a scenario has no options. */
  readonly items: readonly ListItem[];
  /** The table rows of the same text. */
  readonly rows: readonly TableRow[];
}

/** A requirement of a delta spec. */
export interface Requirement {
  readonly slug: string;
  readonly name: string;
  readonly operation: DeltaOperation;
  readonly line: number;
  readonly text: string;
  readonly scenarios: readonly Scenario[];
  /** The list items of its own text, before its first scenario. */
  readonly items: readonly ListItem[];
  /** The table rows of the same text. */
  readonly rows: readonly TableRow[];
  readonly options?: readonly Option[];
}

/** `specs/<capability>/spec.md`. */
export interface DeltaSpec {
  readonly capability: string;
  readonly file: string;
  readonly requirements: readonly Requirement[];
  readonly links: readonly DocLink[];
  readonly source: string;
  /** What is wrong with its option lists (the checks report them). */
  readonly optionIssues: readonly OptionIssue[];
}

interface RawHeading {
  readonly depth: number;
  readonly text: string;
  readonly line: number;
  /** 0-based index of the heading's line. */
  readonly index: number;
}

/** The ATX headings of a Markdown text, outside fenced code. */
const headingsOf = (lines: readonly string[]): readonly RawHeading[] => {
  const headings: RawHeading[] = [];
  let fence: string | undefined;
  lines.forEach((line, index) => {
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1] ?? '';
      if (fence === undefined) fence = marker;
      else if (
        marker.startsWith(fence[0] ?? '') &&
        marker.length >= fence.length
      )
        fence = undefined;
      return;
    }
    if (fence !== undefined) return;
    const match = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (match !== null)
      headings.push({
        depth: (match[1] ?? '').length,
        text: match[2] ?? '',
        line: index + 1,
        index,
      });
  });
  return headings;
};

/** The reader's text of lines `from` (inclusive) to `to` (exclusive). */
const textOfLines = (
  lines: readonly string[],
  from: number,
  to: number,
): string =>
  lexLines(lines.slice(from, to).join('\n'))
    .map(({ token }) => plainText(token).trim())
    .filter((part) => part !== '')
    .join('\n');

/** The items of lines `from` (inclusive) to `to` (exclusive). */
const itemsOfLines = (
  lines: readonly string[],
  from: number,
  to: number,
  settings: { readonly tasks?: boolean; readonly options?: boolean } = {},
): MarkdownItems =>
  listItems(lines.slice(from, to).join('\n'), { ...settings, line: from + 1 });

/** The table rows of lines `from` (inclusive) to `to` (exclusive). */
const rowsOfLines = (
  lines: readonly string[],
  from: number,
  to: number,
  settings: { readonly tasks?: boolean } = {},
): readonly TableRow[] =>
  tableRows(lines.slice(from, to).join('\n'), { ...settings, line: from + 1 });

const optionsOf = (
  options: readonly Option[] | undefined,
): { options?: readonly Option[] } =>
  options === undefined ? {} : { options };

const itemsAndOptions = (
  found: MarkdownItems,
): { items: readonly ListItem[]; options?: readonly Option[] } => ({
  items: found.items,
  ...(found.options === undefined ? {} : { options: found.options }),
});

/** Where a heading's own body ends: the next heading of any depth, else the end. */
const ownEnd = (
  headings: readonly RawHeading[],
  at: number,
  total: number,
): number => headings[at + 1]?.index ?? total;

/** Where the section of a heading ends: the next heading of its depth or higher, else the end. */
const endOf = (
  headings: readonly RawHeading[],
  at: number,
  total: number,
): number =>
  headings.slice(at + 1).find((h) => h.depth <= (headings[at]?.depth ?? 0))
    ?.index ?? total;

/** The links of a document, each placed by the section (a reference) whose lines hold it. */
const docLinks = (
  source: string,
  file: string,
  placeOf: (line: number) => string,
): readonly DocLink[] =>
  lexLines(source).flatMap(({ token, line }) =>
    linksOf(token, line).map((link) => ({
      ...link,
      file,
      place: placeOf(link.line),
    })),
  );

/** Parses `proposal.md`, `design.md` or `tasks.md`: sections with their slugs, links. */
export const parseOpenSpecDoc = (
  name: OpenSpecDoc['name'],
  source: string,
): OpenSpecDoc => {
  const lines = source.split('\n');
  const headings = headingsOf(lines);
  const slugOf = uniqueSlugs();
  const tasks = name === 'tasks';
  const optionIssues: OptionIssue[] = [];
  const preambleEnd = headings[0]?.index ?? lines.length;
  const preamble = itemsOfLines(lines, 0, preambleEnd, { tasks });
  optionIssues.push(...preamble.issues);
  const sections = headings.map((heading, at): Section => {
    const shortAnchor =
      name === 'design' ? designShortAnchor(heading.text) : undefined;
    const bodyEnd = ownEnd(headings, at, lines.length);
    const own = itemsOfLines(lines, heading.index + 1, bodyEnd, { tasks });
    optionIssues.push(...own.issues);
    return {
      slug: slugOf(heading.text),
      ...(shortAnchor === undefined ? {} : { shortAnchor }),
      heading: heading.text,
      depth: heading.depth,
      line: heading.line,
      text: textOfLines(
        lines,
        heading.index,
        endOf(headings, at, lines.length),
      ),
      ...itemsAndOptions(own),
      rows: rowsOfLines(lines, heading.index + 1, bodyEnd, { tasks }),
    };
  });
  const file = `openspec/${name}.md`;
  const placeOf = (line: number): string => {
    const section = sections.filter((s) => s.line <= line).at(-1);
    return section === undefined
      ? `openspec:${name}`
      : `openspec:${name}#${section.shortAnchor ?? section.slug}`;
  };
  return {
    name,
    file,
    sections,
    links: docLinks(source, file, placeOf),
    source,
    ...itemsAndOptions(preamble),
    rows: rowsOfLines(lines, 0, preambleEnd, { tasks }),
    optionIssues,
  };
};

/** The tasks of `tasks.md`: `- [ ] 2.3 Text` with their numbers. */
export const parseTasks = (source: string): readonly Task[] => {
  const under = new Map(
    [...listItems(source, { tasks: true }).tasks]
      .reverse()
      .map((task) => [task.number, task] as const),
  );
  const rowsUnder = new Map(
    [...taskRows(source)]
      .reverse()
      .map((task) => [task.number, task.rows] as const),
  );
  return source.split('\n').flatMap((line, index) => {
    const match = /^\s*[-*]\s+\[([ xX])\]\s+(\d+(?:\.\d+)*)\.?\s+(.*)$/.exec(
      line,
    );
    return match === null
      ? []
      : [
          {
            number: match[2] ?? '',
            text: (match[3] ?? '').trim(),
            done: match[1] !== ' ',
            line: index + 1,
            items: under.get(match[2] ?? '')?.items ?? [],
            rows: rowsUnder.get(match[2] ?? '') ?? [],
            ...optionsOf(under.get(match[2] ?? '')?.options),
          },
        ];
  });
};

const OPERATION = /^(ADDED|MODIFIED|REMOVED|RENAMED)\s+Requirements$/i;

/** Parses a delta spec: its requirements by operation, their scenarios, links. */
export const parseDeltaSpec = (
  capability: string,
  source: string,
): DeltaSpec => {
  const lines = source.split('\n');
  const headings = headingsOf(lines);
  const requirementSlug = uniqueSlugs();
  const requirements: Requirement[] = [];
  const optionIssues: OptionIssue[] = [];
  let operation: DeltaOperation | undefined;
  headings.forEach((heading, at) => {
    const op = heading.depth === 2 ? OPERATION.exec(heading.text) : null;
    if (heading.depth === 2)
      operation =
        op === null
          ? undefined
          : ((op[1] ?? '').toLowerCase() as DeltaOperation);
    const requirement =
      heading.depth === 3 ? /^Requirement:\s*(.+)$/.exec(heading.text) : null;
    if (requirement === null || operation === undefined) return;
    const end = endOf(headings, at, lines.length);
    const scenarioSlug = uniqueSlugs();
    const scenarios = headings.flatMap((h, index): Scenario[] => {
      const scenario =
        h.depth === 4 && h.index > heading.index && h.index < end
          ? /^Scenario:\s*(.+)$/.exec(h.text)
          : null;
      if (scenario === null) return [];
      const name = (scenario[1] ?? '').trim();
      const bodyEnd = Math.min(end, ownEnd(headings, index, lines.length));
      const steps = itemsOfLines(lines, h.index + 1, bodyEnd, {
        options: false,
      });
      optionIssues.push(...steps.issues);
      return [
        {
          slug: scenarioSlug(name),
          items: steps.items,
          rows: rowsOfLines(lines, h.index + 1, bodyEnd),
          name,
          line: h.line,
          text: textOfLines(
            lines,
            h.index,
            Math.min(end, endOf(headings, index, lines.length)),
          ),
        },
      ];
    });
    const name = (requirement[1] ?? '').trim();
    const bodyEnd = Math.min(end, ownEnd(headings, at, lines.length));
    const own = itemsOfLines(lines, heading.index + 1, bodyEnd);
    optionIssues.push(...own.issues);
    requirements.push({
      slug: requirementSlug(name),
      name,
      operation,
      line: heading.line,
      text: textOfLines(lines, heading.index, end),
      scenarios,
      ...itemsAndOptions(own),
      rows: rowsOfLines(lines, heading.index + 1, bodyEnd),
    });
  });
  const file = `openspec/specs/${capability}/spec.md`;
  const placeOf = (line: number): string => {
    const requirement = requirements.filter((r) => r.line <= line).at(-1);
    return requirement === undefined
      ? `spec:${capability}`
      : `spec:${capability}#${requirement.slug}`;
  };
  return {
    capability,
    file,
    requirements,
    links: docLinks(source, file, placeOf),
    source,
    optionIssues,
  };
};

/** The capability's slug from its folder name (already kebab-case; slugged to be safe). */
export const capabilitySlug = (folder: string): string => slug(folder);
