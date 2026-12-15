import type {
  DeltaOperation,
  DeltaSpec,
  OpenSpecChange,
  OpenSpecDoc,
  Requirement,
  Scenario,
} from '@changebook/format';

/**
 * The OpenSpec change cut into what the Spec tab and the pane show (add-web D7): documents as sections under their
 * headings, requirements with their text and scenario steps, tasks with their numbers. Every part carries the
 * canonical reference of its target, the `data-cb-target` of comment mode (D9).
 */

/** A run of a section's body: Markdown, or a task of `tasks.md`. */
export type BodyPart =
  | { readonly kind: 'markdown'; readonly text: string }
  | { readonly kind: 'task'; readonly task: TaskView };

/** A task with its number and its whole text (continuation lines included). */
export interface TaskView {
  readonly ref: string;
  readonly number: string;
  readonly text: string;
  readonly done: boolean;
  /** What is nested under the task (its own list items, an option list), as Markdown; empty when nothing. */
  readonly nested: string;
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

export interface ScenarioView {
  readonly ref: string;
  readonly name: string;
  readonly steps: readonly ScenarioStep[];
  /** What the scenario says besides its steps, as Markdown. */
  readonly rest: string;
}

export interface RequirementView {
  readonly ref: string;
  readonly name: string;
  readonly operation: DeltaOperation;
  /** The requirement's text under its heading, before the scenarios, as Markdown. */
  readonly body: string;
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
    while (at + 1 < lines.length && continues(lines[at + 1] ?? ''))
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
  const first = doc.sections[0]?.line ?? lines.length + 1;
  const preamble = linesOf(lines, 1, first);
  if (preamble.trim() !== '')
    sections.push({
      ref: docRef,
      heading: '',
      depth: 0,
      anchor: '',
      parts: partsOf(preamble, tasks),
    });
  doc.sections.forEach((section, at) => {
    const anchor = section.shortAnchor ?? section.slug;
    const end = doc.sections[at + 1]?.line ?? lines.length + 1;
    sections.push({
      ref: `${docRef}#${anchor}`,
      heading: plainHeading(section.heading),
      depth: section.depth,
      anchor,
      parts: partsOf(linesOf(lines, section.line + 1, end), tasks),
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

/** A scenario's steps (`- **WHEN** …`, continuation lines joined) and the rest of its text. */
export const scenarioSteps = (
  body: string,
): { readonly steps: readonly ScenarioStep[]; readonly rest: string } => {
  const steps: { word: string; text: string }[] = [];
  const rest: string[] = [];
  for (const line of body.split('\n')) {
    const step = STEP.exec(line);
    const last = steps.at(-1);
    if (step !== null)
      steps.push({ word: step[1] ?? '', text: (step[2] ?? '').trim() });
    else if (last !== undefined && rest.length === 0 && continues(line))
      last.text = `${last.text} ${line.trim()}`;
    else rest.push(line);
  }
  return { steps, rest: rest.join('\n').trim() };
};

const scenarioView = (
  lines: readonly string[],
  capability: string,
  requirement: Requirement,
  scenario: Scenario,
  end: number,
): ScenarioView => ({
  ref: `spec:${capability}#${requirement.slug}/${scenario.slug}`,
  name: scenario.name,
  ...scenarioSteps(
    linesOf(
      lines,
      scenario.line + 1,
      Math.min(end, endAfter(lines, scenario.line, 4)),
    ),
  ),
});

/** A delta spec's requirements with their text and scenarios. */
export const capabilityView = (spec: DeltaSpec): CapabilityView => {
  const lines = spec.source.split('\n');
  return {
    ref: `spec:${spec.capability}`,
    capability: spec.capability,
    requirements: spec.requirements.map((requirement): RequirementView => {
      const end = endAfter(lines, requirement.line, 3);
      const bodyEnd = requirement.scenarios[0]?.line ?? end;
      return {
        ref: `spec:${spec.capability}#${requirement.slug}`,
        name: requirement.name,
        operation: requirement.operation,
        body: linesOf(lines, requirement.line + 1, bodyEnd),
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
