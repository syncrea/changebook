import {
  formatReference,
  INTRO_STEP,
  parseTarget,
  type Block,
  type Diagram,
  type Option,
  type Step,
  type StepNews,
  type StepsSince,
  type Walkthrough,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

/** A block of the walkthrough as the web shows it: its target and what it renders from. */
export interface BlockView {
  /** `walk:<step>/<n>`: the comment target and the place of its references. */
  readonly target: string;
  /** "¶ 2 · Then the command line…" (comment mode's label). */
  readonly label: string;
  readonly kind: Block['kind'];
  readonly raw: string;
  readonly diagram?: Diagram;
  /** A diagram's linked nodes: node id → canonical reference. */
  readonly links: Readonly<Record<string, string>>;
  /** The options of the option list right after the block: it asks a quick decision (D4). */
  readonly options?: readonly Option[];
}

/** A step: its number (0 for the intro), its name, its blocks, and the step after it. */
export interface StepView {
  readonly slug: string;
  /** 0 for the intro, then 1, 2, … */
  readonly number: number;
  /** The heading as written (Markdown), `''` for the intro. */
  readonly heading: string;
  /** The heading as plain text: the rail's tooltip, the step line. */
  readonly name: string;
  /** `walk:<step>`. */
  readonly target: string;
  readonly blocks: readonly BlockView[];
  /** The next step's slug and name ("Next: …"), absent on the last. */
  readonly next?: { readonly slug: string; readonly name: string };
}

/** A reference in its canonical form, or undefined when it is none. */
export const canonicalOf = (
  ref: string | null | undefined,
): string | undefined => {
  if (ref === null || ref === undefined) return undefined;
  const parsed = parseTarget(ref);
  return parsed.ok ? formatReference(parsed.value) : undefined;
};

/** A diagram's `click` links by node, canonical; links that are not references are left out. */
export const diagramLinks = (
  diagram: Diagram | undefined,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    (diagram?.clicks ?? []).flatMap((click) => {
      const ref = canonicalOf(click.ref);
      return ref === undefined ? [] : [[click.node, ref]];
    }),
  );

const KIND_WORDS: Partial<Record<Block['kind'], string>> = {
  diagram: 'Diagram',
  code: 'Code block',
  image: 'Image',
  list: 'List',
  table: 'Table',
  blockquote: 'Quote',
};

const SHORT = 28;

const shortName = (name: string): string =>
  name.length > SHORT ? `${name.slice(0, SHORT - 1)}…` : name;

const nameOf = (step: Step): string =>
  step.heading === ''
    ? 'Intro'
    : step.heading
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[`*_]/g, '')
        .trim();

const blockView = (step: Step, name: string, block: Block): BlockView => {
  const where = step.slug === INTRO_STEP ? 'Intro' : shortName(name);
  const kind = KIND_WORDS[block.kind] ?? `¶ ${block.n}`;
  return {
    target: `walk:${step.slug}/${block.n}`,
    label: `${kind} · ${where}`,
    kind: block.kind,
    raw: block.raw,
    ...(block.diagram === undefined ? {} : { diagram: block.diagram }),
    links: diagramLinks(block.diagram),
    ...(block.options === undefined ? {} : { options: block.options }),
  };
};

/**
 * The steps of a walkthrough as the tab shows them, the intro first (number 0, also when it has no blocks, so the
 * story always has a top). The intro's blocks and the steps' headings come from the format's parser.
 */
export const stepViewsOf = (
  walkthrough: Walkthrough | undefined,
): readonly StepView[] => {
  const steps = walkthrough?.steps ?? [];
  const named = steps.map((step) => ({ step, name: nameOf(step) }));
  return named.map(({ step, name }, i) => {
    const after = named[i + 1];
    return {
      slug: step.slug,
      number: i,
      heading: step.heading,
      name,
      target: `walk:${step.slug}`,
      blocks: step.blocks.map((block) => blockView(step, name, block)),
      ...(after === undefined
        ? {}
        : { next: { slug: after.step.slug, name: after.name } }),
    };
  });
};

/** The step a walkthrough place is in (`walk:second/2/main` → `second`), or undefined. */
export const stepOfPlace = (place: string | null): string | undefined => {
  if (place === null) return undefined;
  const parsed = parseTarget(place);
  return parsed.ok && parsed.value.kind === 'walk'
    ? parsed.value.step
    : undefined;
};

/** What the rail marks on a step: open threads (pencil), only resolved ones (grey), or nothing. */
export type StepThreads = 'open' | 'resolved';

/** Per step slug, whether threads sit on it or inside it (drafts left out). */
export const stepThreadsOf = (
  threads: readonly Thread[],
): ReadonlyMap<string, StepThreads> => {
  const marks = new Map<string, StepThreads>();
  for (const thread of threads) {
    if (thread.draft) continue;
    const step = stepOfPlace(thread.placement.target ?? thread.anchor.target);
    if (step === undefined || thread.placement.result === 'outdated') continue;
    if (thread.state === 'open') marks.set(step, 'open');
    else if (!marks.has(step)) marks.set(step, 'resolved');
  }
  return marks;
};

/** What a step's mark says, after its heading and in the rail's label; a step with nothing new has none. */
export const NEWS_WORDS: Readonly<Record<StepNews, string | null>> = {
  new: 'New',
  changed: 'Changed',
  code: 'Code changed',
  same: null,
};

/** "2 steps changed, 1 new, 1 removed": what a reader of the earlier version has to look at again. */
export const newsLine = (since: StepsSince): string => {
  const steps = [...since.steps].filter(([slug]) => slug !== INTRO_STEP);
  const count = (...of: readonly StepNews[]): number =>
    steps.filter(([, news]) => of.includes(news)).length;
  const changed = count('changed', 'code');
  const parts = [
    ...(['changed', 'code'].includes(since.steps.get(INTRO_STEP) ?? 'same')
      ? ['the intro changed']
      : []),
    ...(changed > 0
      ? [`${changed} ${changed === 1 ? 'step' : 'steps'} changed`]
      : []),
    ...(count('new') > 0 ? [`${count('new')} new`] : []),
    ...(since.removed.length > 0 ? [`${since.removed.length} removed`] : []),
  ];
  return parts.length === 0 ? 'no step changed' : parts.join(', ');
};

/**
 * The step in view while scrolling: the last one whose top has passed `line` (the bottom of the sticky step
 * line plus some air); the first step before any has.
 */
export const stepInView = (tops: readonly number[], line: number): number => {
  let current = 0;
  tops.forEach((top, i) => {
    if (top <= line) current = i;
  });
  return current;
};

/** What {@link scrollToShow} reads of an element's box. */
interface Span {
  readonly top: number;
  readonly bottom: number;
}

/**
 * How far a scrolling list must scroll so that `item` is in it with the next item visible too; 0 when it is.
 */
export const scrollToShow = (list: Span, item: Span): number => {
  const air = item.bottom - item.top;
  if (item.top - air < list.top) return item.top - air - list.top;
  if (item.bottom + air > list.bottom) return item.bottom + air - list.bottom;
  return 0;
};
