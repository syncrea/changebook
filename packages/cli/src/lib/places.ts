import {
  boxWord,
  locateReference,
  NO_PARTS,
  parseTarget,
  readTarget,
  type Diagram,
  type VersionIndex,
  type LineRange,
  type Option,
  type PartPath,
  type Reference,
  type Thread,
} from '@changebook/format';

/** Finds what an agent needs to name a place: a version's index, when it has one. */
export type IndexOf = (version: number) => VersionIndex | undefined;

const lineText = (lines: LineRange): string =>
  `${lines.first}${lines.last === lines.first ? '' : `-${lines.last}`}${lines.side === 'old' ? ' (old side)' : ''}`;

const BLOCK_WORDS: Readonly<Record<string, string>> = {
  diagram: 'diagram',
  heading: 'heading',
  list: 'list',
  table: 'table',
  code: 'code block',
  blockquote: 'quote',
  image: 'image',
};

/** A box of a diagram: a participant or an entity by the name it shows, every other box by its id. */
const boxPlace = (id: string, diagram: Diagram | undefined): string => {
  const word = boxWord(diagram?.type ?? '');
  const name =
    word === 'node'
      ? id
      : (diagram?.nodes.find((node) => node.id === id)?.label ?? id);
  return `${word} ${name}`;
};

const walkPlace = (
  reference: Extract<Reference, { kind: 'walk' }>,
  index: VersionIndex | undefined,
): string => {
  const step = index?.walkthrough?.steps.find((s) => s.slug === reference.step);
  const name =
    step === undefined
      ? reference.step
      : step.heading === ''
        ? 'intro'
        : step.heading;
  const block =
    reference.block === undefined
      ? undefined
      : step?.blocks.find((b) => b.n === reference.block);
  const blockText =
    reference.block === undefined
      ? ''
      : `, ${block === undefined ? 'block' : (BLOCK_WORDS[block.kind] ?? 'paragraph')} ${reference.block}`;
  return `walkthrough step ${JSON.stringify(name)}${blockText}${reference.node === undefined ? '' : `, ${boxPlace(reference.node, block?.diagram)}`}`;
};

/** A target's label, located in the served skeleton (lean-version-index D2): file targets are not stored in it. */
const labelOf = (
  target: string,
  index: VersionIndex | undefined,
): string | undefined => {
  if (index === undefined) return undefined;
  const found = locateReference(index, target);
  return found.ok ? found.value.label : undefined;
};

/** A task number of `tasks.md` (`2.3`), as against a section's slug. */
const TASK_NUMBER = /^\d+(\.\d+)*$/;

/** A reference that a list item's path or a part can follow. */
type ItemReference = Extract<Reference, { kind: 'walk' | 'spec' | 'openspec' }>;

/** The place of a target that holds list items, rows, messages or notes, without their path. */
const parentPlace = (
  reference: Reference,
  target: string,
  index: VersionIndex | undefined,
): string => {
  switch (reference.kind) {
    case 'walk':
      return walkPlace(reference, index);
    case 'spec': {
      const detail =
        labelOf(target, index) ??
        (reference.scenario === undefined
          ? reference.requirement
          : `${reference.requirement} / ${reference.scenario}`);
      return `spec ${reference.capability}${reference.requirement === undefined || detail === undefined ? '' : ` / ${detail}`}`;
    }
    case 'openspec': {
      if (reference.anchor === undefined) return reference.document;
      if (reference.document === 'tasks' && TASK_NUMBER.test(reference.anchor))
        return `task ${reference.anchor}`;
      return `${reference.document} ${JSON.stringify(labelOf(target, index) ?? reference.anchor)}`;
    }
    default:
      return labelOf(target, index) ?? target;
  }
};

/**
 * The place of a list item (add-list-items-and-quick-decisions D10): its parent's place and its path,
 * `design "Open Questions", item 3`, `task 2.3, item 1`, `spec greeting / Scenario 'No name', step 2`.
 */
const itemPlace = (
  reference: ItemReference,
  target: string,
  index: VersionIndex | undefined,
): string => {
  const { item = [], ...parent } = reference;
  const word =
    reference.kind === 'spec' && reference.scenario !== undefined
      ? 'step'
      : 'item';
  return `${parentPlace(parent, target.slice(0, target.indexOf('~')), index)}, ${word} ${item.join('.')}`;
};

/** What a row, message or note is called, in brackets: a row's first cell, a message's ends and words, a note's words. */
const partName = (
  part: PartPath,
  target: string,
  index: VersionIndex | undefined,
): string => {
  if (index === undefined) return '';
  const found = readTarget(index, NO_PARTS, target);
  if (!found.ok) return '';
  const { text } = found.value;
  const name = part.kind === 'row' ? (text.split('\t')[0] ?? '').trim() : text;
  if (name === '') return '';
  return ` (${part.kind === 'message' ? name : JSON.stringify(name)})`;
};

/**
 * The place of a table row, message or note (add-rows-and-diagram-parts D11): its parent's place, its number and its
 * name, `design "Context", row 5 ("Counter")`, `… diagram 1, message 4 (login page → API: signature)`.
 */
const partPlace = (
  reference: ItemReference & { readonly part: PartPath },
  target: string,
  index: VersionIndex | undefined,
): string => {
  const { part, ...parent } = reference;
  return `${parentPlace(parent, target.slice(0, target.indexOf('~')), index)}, ${part.kind} ${part.n}${partName(part, target, index)}`;
};

/**
 * Where a comment target is, as an agent opens it (add-cli D10): `src/guard.ts:12-13`, `walkthrough step
 * "Then the passkey", paragraph 3`, `spec greeting / Requirement 'Greet by name'`, `design "Open Questions",
 * item 3`.
 */
export const placeOf = (target: string, index?: VersionIndex): string => {
  const parsed = parseTarget(target);
  if (!parsed.ok) return target;
  const reference = parsed.value;
  if ('part' in reference && reference.part !== undefined)
    return partPlace({ ...reference, part: reference.part }, target, index);
  switch (reference.kind) {
    case 'bundle':
      return 'the change as a whole';
    case 'patch':
      if (reference.hunk !== undefined)
        return `${reference.path} hunk ${reference.hunk}`;
      return reference.lines === undefined
        ? `${reference.path} (diff)`
        : `${reference.path}:${lineText(reference.lines)}`;
    case 'code':
      return reference.lines === undefined
        ? reference.path
        : `${reference.path}:${lineText(reference.lines)}`;
    case 'walk':
    case 'spec':
      return reference.item === undefined
        ? parentPlace(reference, target, index)
        : itemPlace(reference, target, index);
    case 'openspec':
      return reference.item === undefined
        ? (labelOf(target, index) ?? target)
        : itemPlace(reference, target, index);
    default:
      return labelOf(target, index) ?? target;
  }
};

const samePath = (a: string, b: string): string | undefined => {
  const left = parseTarget(a);
  const right = parseTarget(b);
  if (!left.ok || !right.ok) return undefined;
  const l = left.value;
  const r = right.value;
  return (l.kind === 'patch' || l.kind === 'code') &&
    l.kind === r.kind &&
    l.path === r.path &&
    l.lines !== undefined &&
    r.lines !== undefined
    ? lineText(l.lines)
    : undefined;
};

/** Where a thread sits in the version asked for, with its placement (`moved from …`, `changed since vN`). */
export const threadPlace = (thread: Thread, indexOf: IndexOf): string => {
  const { anchor, placement } = thread;
  const target = placement.target ?? anchor.target;
  const here = placeOf(target, indexOf(placement.version));
  switch (placement.result) {
    case 'same':
      return here;
    case 'moved': {
      const from =
        samePath(anchor.target, target) ??
        placeOf(anchor.target, indexOf(anchor.version));
      return `${here} (moved from ${from} in v${anchor.version})`;
    }
    case 'changed':
      return `${here} (changed since v${anchor.version})`;
    default:
      return `${placeOf(anchor.target, indexOf(anchor.version))} (outdated since v${anchor.version})`;
  }
};

const indent = (text: string, prefix: string): string =>
  text
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');

/** A decision of a thread as an agent reads it (add-list-items-and-quick-decisions D10): `comments --json` adds it. */
export interface Decision {
  /** What the options answer: the item's text (its first line), or the text right before the option list. */
  readonly question: string;
  readonly options: readonly (Required<Option> & {
    readonly chosen: boolean;
  })[];
  /** The picked option's id. */
  readonly chosen: string;
  /** The id of the option the author marked `(*)`, when there is one. */
  readonly recommended?: string;
}

const isItem = (target: string): boolean => target.includes('~');

/** The question a decision answers, from the snapshot of its target when it was picked. */
const questionOf = (thread: Thread): string => {
  const lines = thread.anchor.snapshot
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return (isItem(thread.anchor.target) ? lines[0] : lines.at(-1)) ?? '';
};

/** A thread's decision: the question, the options it was picked from, the pick and the recommended one; none without a choice. */
export const decisionOf = (thread: Thread): Decision | undefined => {
  const { choice } = thread;
  if (choice === undefined) return undefined;
  const given = thread.anchor.options ?? [];
  const options = (
    given.some((o) => o.id === choice.option)
      ? given
      : [...given, { id: choice.option, label: choice.label }]
  ).map((o) => ({
    id: o.id,
    label: o.label,
    recommended: o.recommended === true,
    chosen: o.id === choice.option,
  }));
  const recommended = options.find((o) => o.recommended)?.id;
  return {
    question: questionOf(thread),
    options,
    chosen: choice.option,
    ...(recommended === undefined ? {} : { recommended }),
  };
};

/** A decision as text: the question, every option, `(x)` on the pick, `(*)` on a recommended one not picked. */
const decisionText = (decision: Decision): readonly string[] => {
  const width = Math.max(...decision.options.map((o) => o.label.length));
  return [
    `  decision: ${decision.question}`,
    ...decision.options.map((o) => {
      const mark = o.chosen ? '(x)' : o.recommended ? '(*)' : '( )';
      const note = o.chosen
        ? `  <- picked${o.recommended ? ' (recommended)' : ''}`
        : '';
      return `    ${mark} ${note === '' ? o.label : o.label.padEnd(width)}${note}`;
    }),
  ];
};

/**
 * A thread as text: its place and reference, the quote, the snapshot when the place changed, a decision's question
 * and options, body and replies.
 */
export const formatThread = (thread: Thread, indexOf: IndexOf): string => {
  const target = thread.placement.target ?? thread.anchor.target;
  const lines = [
    `${thread.id}  ${thread.state}${thread.resolvedIn === undefined ? '' : ` in v${thread.resolvedIn}`}  ${threadPlace(thread, indexOf)}`,
    `  ref: ${target}`,
  ];
  if (thread.anchor.quote !== undefined)
    lines.push(`  quote: ${JSON.stringify(thread.anchor.quote.exact)}`);
  if (
    thread.placement.result === 'changed' ||
    thread.placement.result === 'outdated'
  )
    lines.push(
      `  was (v${thread.anchor.version}):`,
      indent(thread.anchor.snapshot, '    | '),
    );
  const decision = decisionOf(thread);
  if (decision !== undefined) lines.push(...decisionText(decision));
  lines.push(
    thread.body === ''
      ? `  ${thread.author.name}: (no note)`
      : `  ${thread.author.name}:\n${indent(thread.body, '    ')}`,
  );
  for (const reply of thread.replies) {
    const what = reply.kind === 'reply' ? '' : ` (${reply.kind})`;
    lines.push(
      `  ${reply.author.name}${what}${reply.version === undefined ? '' : ` in v${reply.version}`}:`,
    );
    if (reply.body !== '') lines.push(indent(reply.body, '    '));
  }
  return lines.join('\n');
};

/** The versions whose index {@link formatThread} reads for the threads (only where a target needs a label). */
export const versionsToIndex = (
  threads: readonly Thread[],
): readonly number[] => {
  const needs = (target: string): boolean =>
    /^(walk|spec|openspec):/.test(target);
  const versions = new Set<number>();
  for (const thread of threads) {
    if (needs(thread.placement.target ?? thread.anchor.target))
      versions.add(thread.placement.version);
    if (thread.placement.result !== 'same' && needs(thread.anchor.target))
      versions.add(thread.anchor.version);
  }
  return [...versions].sort((a, b) => a - b);
};
