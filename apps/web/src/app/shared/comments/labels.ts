import {
  formatReference,
  itemNumber,
  locateReference,
  type BlockKind,
  type Reference,
  type VersionIndex,
} from '@changebook/format';

import { parsedOf } from '../../data/references';

const BLOCK_WORDS: Readonly<Record<BlockKind, string>> = {
  paragraph: '¶',
  list: 'List',
  table: 'Table',
  blockquote: 'Quote',
  code: 'Code block',
  diagram: 'Diagram',
  image: 'Image',
  heading: 'Heading',
  hr: 'Rule',
  html: 'Block',
};

const SHORT = 28;

const shorten = (text: string): string =>
  text.length > SHORT ? `${text.slice(0, SHORT - 1).trimEnd()}…` : text;

const baseName = (path: string): string => path.split('/').at(-1) ?? path;

const span = (first: number, last: number): string =>
  first === last ? `Line ${first}` : `Lines ${first}–${last}`;

/** The label of a step, a block or a node of the walkthrough. */
const walkLabel = (
  parsed: Extract<Reference, { kind: 'walk' }>,
  index: VersionIndex | null | undefined,
  label: string | undefined,
): string => {
  const steps = index?.walkthrough?.steps ?? [];
  const at = steps.findIndex((s) => s.slug === parsed.step);
  const step = steps[at];
  const stepName =
    step === undefined
      ? parsed.step
      : step.heading === ''
        ? 'Intro'
        : shorten(step.heading);
  if (parsed.block === undefined)
    return step === undefined || step.heading === '' ? stepName : `Step ${at}`;
  if (parsed.node !== undefined) return label ?? `Node '${parsed.node}'`;
  const block = step?.blocks[parsed.block - 1];
  const word = block === undefined ? '¶' : BLOCK_WORDS[block.kind];
  return word === '¶'
    ? `¶ ${parsed.block} · ${stepName}`
    : `${word} · ${stepName}`;
};

const lineLabel = (
  parsed: Extract<Reference, { kind: 'patch' | 'code' }>,
): string => {
  const name = baseName(parsed.path);
  if (parsed.lines !== undefined)
    return `${span(parsed.lines.first, parsed.lines.last)}${parsed.lines.side === 'old' ? ' (old)' : ''} · ${name}`;
  if (parsed.kind === 'patch' && parsed.hunk !== undefined)
    return `Hunk ${parsed.hunk} · ${name}`;
  return parsed.kind === 'patch' ? `File · ${name}` : `Whole file · ${name}`;
};

/** "Item 3 · Open Questions", "Item 2.1 · List · The guard", "Step 2 · Scenario 'No name'" (D6). */
const itemLabel = (
  parsed: Extract<Reference, { kind: 'walk' | 'spec' | 'openspec' }>,
  index: VersionIndex | null | undefined,
): string => {
  const path = parsed.item ?? [];
  const parent = formatReference({ ...parsed, item: [] });
  const scenario = parsed.kind === 'spec' && parsed.scenario !== undefined;
  const word = scenario && path.length === 1 ? 'Step' : 'Item';
  return `${word} ${itemNumber(path)} · ${targetLabel(parent, index)}`;
};

/**
 * The short label of a comment target, as the target outline, the composer and a thread name it (add-web D9):
 * "Line 22 · middleware.ts", "¶ 3 · Then the passkey", "Node 'main'", "Requirement 'Greet by name'". Without an
 * index (a target of another version) it says what the reference alone tells.
 */
export const targetLabel = (
  ref: string,
  index?: VersionIndex | null,
): string => {
  const parsed = parsedOf(ref);
  if (parsed === undefined) return ref;
  if (
    (parsed.kind === 'walk' ||
      parsed.kind === 'spec' ||
      parsed.kind === 'openspec') &&
    parsed.item !== undefined
  )
    return itemLabel(parsed, index);
  const resolved =
    index === undefined || index === null
      ? undefined
      : locateReference(index, ref);
  const label = resolved?.ok === true ? resolved.value.label : undefined;
  switch (parsed.kind) {
    case 'patch':
    case 'code':
      return lineLabel(parsed);
    case 'walk':
      return walkLabel(parsed, index, label);
    case 'bundle':
      return 'The change';
    default:
      return label ?? ref;
  }
};
