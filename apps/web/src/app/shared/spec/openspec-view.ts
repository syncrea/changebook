import {
  listItems,
  tableRows,
  taskRows,
  type DeltaOperation,
  type DeltaSpec,
  type ListItem,
  type OpenSpecChange,
  type OpenSpecDoc,
  type Requirement,
  type Scenario,
  type TableRow,
} from '@changebook/format';

/**
 * The OpenSpec change cut into what the Spec tab and the pane show (add-web D7): documents as sections under their
 * headings, requirements with their text and scenario steps, tasks with their numbers. Every part carries the
 * canonical reference of its target, the `data-cb-target` of comment mode (D9).
 */

/**
 * How the table rows of a piece of Markdown are numbered as targets (options of `renderMarkdown`): on from
 * `rowOffset`, up to `rowCount`, the rows the format counts for the target (0: none can be a target).
 */
export interface RowMarks {
  readonly rowOffset: number;
  readonly rowCount: number;
}

/** A run of a section's body: Markdown, or a task of `tasks.md`. */
export type BodyPart =
  | {
      readonly kind: 'markdown';
      readonly text: string;
      /** Only when it holds table rows. */
      readonly rows?: RowMarks;
    }
  | { readonly kind: 'task'; readonly task: TaskView };

/** A task with its number and its whole text (continuation lines included). */
export interface TaskView {
  readonly ref: string;
  readonly number: string;
  readonly text: string;
  readonly done: boolean;
  /** What is nested under the task (its own list items, an option list), as Markdown; empty when nothing. */
  readonly nested: string;
  /** The table rows of {@link nested}, when it has any. */
  readonly rows?: RowMarks;
}

/** A heading of a document and the text under it up to the next heading of any depth. */
export interface SectionView {
  /** `openspec:design#d1`; the document's own reference for text before the first heading. */
  readonly ref: string;
  /** The heading in plain words; empty for text before the first heading. */
  readonly heading: string;
  readonly depth: number;
  /** The heading's anchor: the design's short anchor (`d1`) or its slug. */
  readonly anchor: string;
  readonly parts: readonly BodyPart[];
}

/** A document shown as sections. */
export interface DocView {
  readonly ref: string;
  readonly name: OpenSpecDoc['name'];
  readonly sections: readonly SectionView[];
}

/** One line of a scenario: WHEN, THEN, AND, GIVEN or BUT, and its words. */
export interface ScenarioStep {
  readonly word: string;
  readonly text: string;
}

/** The item paths of a scenario's parts as the format numbers them (`[1, 1]`: nested under the first step). */
export interface ScenarioPaths {
  /** Of each step. */
  readonly steps: readonly (readonly number[])[];
  /** Of each top-level item of the rest. */
  readonly rest: readonly (readonly number[])[];
}

export interface ScenarioView {
  readonly ref: string;
  readonly name: string;
  readonly steps: readonly ScenarioStep[];
  /** What the scenario says besides its steps, as Markdown. */
  readonly rest: string;
  /** Which items these are; absent when the web cuts the text otherwise than the format: then none is a target. */
  readonly paths?: ScenarioPaths;
  /** The table rows of {@link rest}, when it has any. */
  readonly rows?: RowMarks;
}

export interface RequirementView {
  readonly ref: string;
  readonly name: string;
  readonly operation: DeltaOperation;
  /** The requirement's text under its heading, before the scenarios, as Markdown. */
  readonly body: string;
  /** The table rows of {@link body}, when it has any. */
  readonly bodyRows?: RowMarks;
  readonly scenarios: readonly ScenarioView[];
}

export interface CapabilityView {
  readonly ref: string;
  readonly capability: string;
  readonly requirements: readonly RequirementView[];
}

const HEADING = /^\s{0,3}#{1,6}\s/;
const TASK = /^\s*[-*]\s+\[([ xX])\]\s+(\d+(?:\.\d+)*)\.?\s+(.*)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;
const STEP = /^\s*[-*]\s+\*\*(WHEN|THEN|AND|GIVEN|BUT)\*\*:?\s+(.*)$/;

/** A heading's words without Markdown's inline marks (`code`, **strong**). */
export const plainHeading = (heading: string): string =>
  heading.replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');

/** Lines `from` to `to` (1-based, inclusive, exclusive), trimmed of blank lines at both ends. */
const linesOf = (lines: readonly string[], from: number, to: number): string =>
  lines
    .slice(from - 1, to - 1)
    .join('\n')
    .replace(/^\s*\n/, '')
    .trimEnd();

/** Is `line` the continuation of a list item above it (indented, not a new item or heading)? */
const continues = (line: string): boolean =>
  /^\s+\S/.test(line) && !LIST_ITEM.test(line) && !HEADING.test(line);

const TABLE_DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;

/** Does a table start at line `at` (a header row, a delimiter row under it)? It ends the words above it. */
const startsTable = (lines: readonly string[], at: number): boolean => {
  const under = lines[at + 1] ?? '';
  return (
    (lines[at] ?? '').includes('|') &&
    under.includes('|') &&
    TABLE_DELIMITER.test(under)
  );
};

/** Is line `at` nested under the task above it: indented, or blank with indented text after it? */
const nestedUnder = (lines: readonly string[], at: number): boolean => {
  const line = lines[at] ?? '';
  if (line.trim() !== '') return /^\s+\S/.test(line) && !HEADING.test(line);
  const next = lines.slice(at + 1).find((l) => l.trim() !== '');
  return next !== undefined && /^\s+\S/.test(next) && !HEADING.test(next);
};

/** Lines without the indentation they all share, trimmed of blank lines at both ends. */
const dedent = (lines: readonly string[]): string => {
  const indents = lines
    .filter((l) => l.trim() !== '')
    .map((l) => /^\s*/.exec(l)?.[0].length ?? 0);
  const cut = indents.length === 0 ? 0 : Math.min(...indents);
  return lines
    .map((l) => l.slice(cut))
    .join('\n')
    .replace(/^\s*\n/, '')
    .trimEnd();
};

/**
 * How the rows of a target's `texts` (its Markdown as the web cuts it, in order) are numbered: by the format's own
 * `rows` of that target. The texts must show those very rows, else none is marked: a comment never lands on another
 * row. Rows after the target's own (under a deeper heading) stay plain. `before`: rows that are in none of the texts.
 */
const rowMarks = (
  texts: readonly string[],
  rows: readonly TableRow[],
  before = 0,
): readonly (RowMarks | undefined)[] => {
  const found = texts.map((text) => tableRows(text));
  const own = found.flat();
  const agree = rows.slice(before).every((row, i) => row.text === own[i]?.text);
  let rowOffset = before;
  return found.map((part) => {
    if (part.length === 0) return undefined;
    const marks = { rowOffset, rowCount: agree ? rows.length : 0 };
    rowOffset += part.length;
    return marks;
  });
};

const withRows = (marks: RowMarks | undefined): { readonly rows?: RowMarks } =>
  marks === undefined ? {} : { rows: marks };

/** What the format counts in a body: its own table rows and those of each task (`tasks.md` only). */
interface BodyRows {
  readonly own: readonly TableRow[];
  readonly tasks?: ReadonlyMap<string, readonly TableRow[]>;
}

/** Numbers the table rows of a body's parts. */
const markParts = (
  parts: readonly BodyPart[],
  { own, tasks }: BodyRows,
): readonly BodyPart[] => {
  const marks = rowMarks(
    parts.map((part) => (part.kind === 'markdown' ? part.text : '')),
    own,
  );
  return parts.map((part, at): BodyPart => {
    if (part.kind === 'markdown') return { ...part, ...withRows(marks[at]) };
    const { task } = part;
    const [under] = rowMarks([task.nested], tasks?.get(task.number) ?? []);
    return { kind: 'task', task: { ...task, ...withRows(under) } };
  });
};

/** A body split into Markdown and, in `tasks.md`, task rows. */
const partsOf = (body: string, tasks: boolean): readonly BodyPart[] => {
  const parts: BodyPart[] = [];
  let markdown: string[] = [];
  const flush = (): void => {
    const text = markdown.join('\n').trim();
    if (text !== '') parts.push({ kind: 'markdown', text });
    markdown = [];
  };
  const lines = body.split('\n');
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] ?? '';
    const task = tasks ? TASK.exec(line) : null;
    if (task === null) {
      markdown.push(line);
      continue;
    }
    flush();
    const words = [(task[3] ?? '').trim()];
    while (
      at + 1 < lines.length &&
      continues(lines[at + 1] ?? '') &&
      !startsTable(lines, at + 1)
    )
      words.push((lines[++at] ?? '').trim());
    const nested: string[] = [];
    while (at + 1 < lines.length && nestedUnder(lines, at + 1))
      nested.push(lines[++at] ?? '');
    const number = task[2] ?? '';
    parts.push({
      kind: 'task',
      task: {
        ref: `openspec:tasks#${number}`,
        number,
        text: words.join(' '),
        done: task[1] !== ' ',
        nested: dedent(nested),
      },
    });
  }
  flush();
  return parts;
};

/** A document as sections, each to the next heading of any depth (text before the first heading as its own). */
export const docView = (doc: OpenSpecDoc): DocView => {
  const lines = doc.source.split('\n');
  const docRef = `openspec:${doc.name}`;
  const tasks = doc.name === 'tasks';
  const sections: SectionView[] = [];
  // Of two tasks with one number the first is the target, as in the format.
  const underTasks = tasks
    ? new Map(
        [...taskRows(doc.source)]
          .reverse()
          .map((task) => [task.number, task.rows] as const),
      )
    : undefined;
  const bodyParts = (
    body: string,
    own: readonly TableRow[],
  ): readonly BodyPart[] =>
    markParts(partsOf(body, tasks), {
      own,
      ...(underTasks === undefined ? {} : { tasks: underTasks }),
    });
  const first = doc.sections[0]?.line ?? lines.length + 1;
  const preamble = linesOf(lines, 1, first);
  if (preamble.trim() !== '')
    sections.push({
      ref: docRef,
      heading: '',
      depth: 0,
      anchor: '',
      parts: bodyParts(preamble, doc.rows),
    });
  doc.sections.forEach((section, at) => {
    const anchor = section.shortAnchor ?? section.slug;
    const end = doc.sections[at + 1]?.line ?? lines.length + 1;
    sections.push({
      ref: `${docRef}#${anchor}`,
      heading: plainHeading(section.heading),
      depth: section.depth,
      anchor,
      parts: bodyParts(linesOf(lines, section.line + 1, end), section.rows),
    });
  });
  return { ref: docRef, name: doc.name, sections };
};

/** The sections of a document from the one at `anchor` to the end of its part (the next heading of its depth or higher). */
export const sectionRange = (
  view: DocView,
  anchor: string,
): readonly SectionView[] => {
  const start = view.sections.findIndex((s) => s.anchor === anchor);
  if (start < 0) return [];
  const depth = view.sections[start]?.depth ?? 0;
  const after = view.sections.findIndex(
    (s, at) => at > start && s.depth > 0 && s.depth <= depth,
  );
  return view.sections.slice(start, after < 0 ? undefined : after);
};

/** The section of `tasks.md` that holds task `number`. */
export const taskSection = (
  view: DocView,
  number: string,
): SectionView | undefined =>
  view.sections.find((s) =>
    s.parts.some((p) => p.kind === 'task' && p.task.number === number),
  );

/** Every task of a document view, in order. */
export const tasksOf = (
  sections: readonly SectionView[],
): readonly TaskView[] =>
  sections.flatMap((s) =>
    s.parts.flatMap((p) => (p.kind === 'task' ? [p.task] : [])),
  );

/** Where the next heading of `depth` or higher after `line` is, else past the end. */
const endAfter = (
  lines: readonly string[],
  line: number,
  depth: number,
): number => {
  let fence = false;
  for (let at = line; at < lines.length; at++) {
    const text = lines[at] ?? '';
    if (/^\s{0,3}(`{3,}|~{3,})/.test(text)) fence = !fence;
    if (fence) continue;
    const heading = /^\s{0,3}(#{1,6})\s/.exec(text);
    if (heading !== null && (heading[1] ?? '').length <= depth) return at + 1;
  }
  return lines.length + 1;
};

/**
 * A scenario's steps (`- **WHEN** …`, continuation lines joined) and the rest of its text. What is nested under a
 * step (a table, a list) goes to the rest without its indentation, set apart from what follows, so that a table
 * keeps its own rows.
 */
export const scenarioSteps = (
  body: string,
): { readonly steps: readonly ScenarioStep[]; readonly rest: string } => {
  const steps: { word: string; text: string }[] = [];
  const rest: string[] = [];
  const lines = body.split('\n');
  /** Directly after a step's words; under a step, with nothing but nested text since. */
  let joins = false;
  let under = false;
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at] ?? '';
    const step = STEP.exec(line);
    const last = steps.at(-1);
    if (step !== null) {
      steps.push({ word: step[1] ?? '', text: (step[2] ?? '').trim() });
      rest.push('');
      joins = true;
      under = true;
    } else if (
      joins &&
      last !== undefined &&
      continues(line) &&
      !startsTable(lines, at)
    )
      last.text = `${last.text} ${line.trim()}`;
    else if (under && nestedUnder(lines, at)) {
      joins = false;
      const nested = [line];
      while (
        at + 1 < lines.length &&
        nestedUnder(lines, at + 1) &&
        !STEP.test(lines[at + 1] ?? '')
      )
        nested.push(lines[++at] ?? '');
      rest.push(dedent(nested), '');
    } else {
      joins = false;
      under &&= line.trim() === '';
      rest.push(line);
    }
  }
  return { steps, rest: rest.join('\n').trim() };
};

/**
 * The numbers the format gives a scenario's steps and the items of its rest: what is nested under a step stands
 * beside it in the rest, yet is `~1.1`. Undefined when the two do not show the same items: a comment never lands
 * on another item.
 */
const scenarioPaths = (
  lines: readonly string[],
  items: readonly ListItem[],
  { steps, rest }: ReturnType<typeof scenarioSteps>,
): ScenarioPaths | undefined => {
  const stepPaths: (readonly number[])[] = [];
  const others: ListItem[] = [];
  const cut = (item: ListItem): void => {
    if (!STEP.test(lines[item.line - 1] ?? '')) {
      others.push(item);
      return;
    }
    stepPaths.push(item.path);
    item.items.forEach(cut);
  };
  items.forEach(cut);
  const shown = listItems(rest).items;
  const agree =
    stepPaths.length === steps.length &&
    shown.length === others.length &&
    shown.every((item, i) => item.text === others[i]?.text);
  return agree
    ? { steps: stepPaths, rest: others.map((item) => item.path) }
    : undefined;
};

const scenarioView = (
  lines: readonly string[],
  capability: string,
  requirement: Requirement,
  scenario: Scenario,
  end: number,
): ScenarioView => {
  const cut = scenarioSteps(
    linesOf(
      lines,
      scenario.line + 1,
      Math.min(end, endAfter(lines, scenario.line, 4)),
    ),
  );
  const { steps, rest } = cut;
  const paths = scenarioPaths(lines, scenario.items, cut);
  const shown = tableRows(rest).length;
  const [marks] = rowMarks(
    [rest],
    scenario.rows,
    Math.max(0, scenario.rows.length - shown),
  );
  return {
    ref: `spec:${capability}#${requirement.slug}/${scenario.slug}`,
    name: scenario.name,
    steps,
    rest,
    ...(paths === undefined ? {} : { paths }),
    ...withRows(marks),
  };
};

/** A delta spec's requirements with their text and scenarios. */
export const capabilityView = (spec: DeltaSpec): CapabilityView => {
  const lines = spec.source.split('\n');
  return {
    ref: `spec:${spec.capability}`,
    capability: spec.capability,
    requirements: spec.requirements.map((requirement): RequirementView => {
      const end = endAfter(lines, requirement.line, 3);
      const bodyEnd = requirement.scenarios[0]?.line ?? end;
      const body = linesOf(lines, requirement.line + 1, bodyEnd);
      const [bodyRows] = rowMarks([body], requirement.rows);
      return {
        ref: `spec:${spec.capability}#${requirement.slug}`,
        name: requirement.name,
        operation: requirement.operation,
        body,
        ...(bodyRows === undefined ? {} : { bodyRows }),
        scenarios: requirement.scenarios.map((scenario) =>
          scenarioView(lines, spec.capability, requirement, scenario, end),
        ),
      };
    }),
  };
};

/** The documents of the side list, in D7's order: proposal, design, tasks, then each capability. */
export interface SpecEntry {
  readonly ref: string;
  readonly label: string;
  /** A short count beside the label: requirements of a capability, tasks done of all. */
  readonly count: string | null;
  readonly kind: 'document' | 'capability';
}

const DOC_LABELS: Readonly<Record<OpenSpecDoc['name'], string>> = {
  proposal: 'Proposal',
  design: 'Design',
  tasks: 'Tasks',
};

export const specEntries = (change: OpenSpecChange): readonly SpecEntry[] => {
  const docs = (['proposal', 'design', 'tasks'] as const).flatMap(
    (name): SpecEntry[] => {
      if (!change.documents.some((d) => d.name === name)) return [];
      const done = change.tasks.filter((t) => t.done).length;
      return [
        {
          ref: `openspec:${name}`,
          label: DOC_LABELS[name],
          count:
            name === 'tasks' && change.tasks.length > 0
              ? `${done}/${change.tasks.length}`
              : null,
          kind: 'document',
        },
      ];
    },
  );
  return [
    ...docs,
    ...change.specs.map(
      (spec): SpecEntry => ({
        ref: `spec:${spec.capability}`,
        label: spec.capability,
        count: String(spec.requirements.length),
        kind: 'capability',
      }),
    ),
  ];
};

/** The side-list entry a reference falls in (`spec:greeting#x` → `spec:greeting`), or undefined. */
export const entryOf = (ref: string): string | undefined => {
  const spec = /^spec:([^#]+)/.exec(ref);
  if (spec !== null) return `spec:${spec[1] ?? ''}`;
  const doc = /^openspec:(proposal|design|tasks)\b/.exec(ref);
  return doc === null ? undefined : `openspec:${doc[1] ?? ''}`;
};

/** The words of an operation badge. */
export const OPERATION_LABELS: Readonly<Record<DeltaOperation, string>> = {
  added: 'Added',
  modified: 'Modified',
  removed: 'Removed',
  renamed: 'Renamed',
};
