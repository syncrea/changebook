import type { Token, Tokens } from 'marked';

import {
  itemsOfTokens,
  optionList,
  type ListItem,
  type Option,
  type OptionIssue,
} from '../markdown/items.js';
import { rowsOfTokens, type TableRow } from '../markdown/rows.js';
import { hasHtml, lexLines, linksOf, plainText } from '../markdown/lex.js';
import { uniqueSlugs } from '../slug.js';
import { parseDiagram, type Diagram } from './mermaid.js';

/** The step that holds what comes between the title and the first `##` heading. */
export const INTRO_STEP = 'intro';

/** What kind of Markdown a block is. */
export type BlockKind =
  | 'paragraph'
  | 'list'
  | 'table'
  | 'blockquote'
  | 'code'
  | 'diagram'
  | 'image'
  | 'heading'
  | 'hr'
  | 'html';

/** A top-level Markdown token of a step: what a comment on the walkthrough attaches to. */
export interface Block {
  /** The block's number in its step, from 1. */
  readonly n: number;
  readonly kind: BlockKind;
  /** Its 1-based line in `walkthrough.md`. */
  readonly line: number;
  /** Its Markdown source; the web renders a block from it. */
  readonly raw: string;
  /** The text a reader sees (a comment's snapshot); a diagram's source. */
  readonly text: string;
  readonly html: boolean;
  readonly diagram?: Diagram;
  /** Its list items (add-list-items-and-quick-decisions D2). */
  readonly items: readonly ListItem[];
  /** The body rows of its tables (add-rows-and-diagram-parts D2). */
  readonly rows: readonly TableRow[];
  /** The options of the option list right after it (or at the top of its quote): it is a decision. */
  readonly options?: readonly Option[];
}

/** A step of the walkthrough: `intro`, or one `##` heading and its blocks. */
export interface Step {
  readonly slug: string;
  /** The heading's text (`''` for the intro). */
  readonly heading: string;
  readonly line: number;
  readonly blocks: readonly Block[];
  readonly words: number;
}

/** A link or image in the walkthrough, with the place it is made at. */
export interface WalkLink {
  readonly destination: string;
  readonly text: string;
  readonly image: boolean;
  readonly line: number;
  /** `walk:<step>/<block>`. */
  readonly place: string;
}

/** A parsed `walkthrough.md` (add-bundle-format D6). */
export interface Walkthrough {
  /** The `#` heading's text, when the file starts with one. */
  readonly title?: string;
  /** Lines of `#` headings that are not the one title at the top. */
  readonly extraTitles: readonly number[];
  readonly steps: readonly Step[];
  readonly links: readonly WalkLink[];
  /** What is wrong with its option lists (the checks report them). */
  readonly optionIssues: readonly OptionIssue[];
}

const kindOf = (token: Token): BlockKind => {
  switch (token.type) {
    case 'code':
      return (token as Tokens.Code).lang?.trim().split(/\s+/)[0] === 'mermaid'
        ? 'diagram'
        : 'code';
    case 'paragraph': {
      const inline = (token as Tokens.Paragraph).tokens.filter(
        (t) => !(t.type === 'text' && t.raw.trim() === ''),
      );
      return inline.length === 1 && inline[0]?.type === 'image'
        ? 'image'
        : 'paragraph';
    }
    case 'list':
    case 'table':
    case 'blockquote':
    case 'heading':
    case 'hr':
    case 'html':
      return token.type;
    default:
      return 'paragraph';
  }
};

const countWords = (text: string): number =>
  text.split(/\s+/).filter((word) => word !== '').length;

interface StepDraft {
  readonly slug: string;
  readonly heading: string;
  readonly line: number;
  readonly blocks: Block[];
}

/** Parses `walkthrough.md`: the title, the intro, the steps and their blocks, diagrams, links. */
export const parseWalkthrough = (text: string): Walkthrough => {
  const tokens = lexLines(text);
  const slugOf = uniqueSlugs([INTRO_STEP]);
  const steps: StepDraft[] = [
    { slug: INTRO_STEP, heading: '', line: 1, blocks: [] },
  ];
  const links: WalkLink[] = [];
  const extraTitles: number[] = [];
  const optionIssues: OptionIssue[] = [];
  let title: string | undefined;
  const firstContent = tokens.find(({ token }) => token.type !== 'space');
  for (const { token, line } of tokens) {
    if (token.type === 'space') continue;
    const heading =
      token.type === 'heading' ? (token as Tokens.Heading) : undefined;
    if (heading?.depth === 1) {
      if (firstContent?.token === token) title = heading.text.trim();
      else extraTitles.push(line);
      continue;
    }
    if (heading?.depth === 2) {
      steps.push({
        slug: slugOf(heading.text),
        heading: heading.text.trim(),
        line,
        blocks: [],
      });
      continue;
    }
    const step = steps[steps.length - 1] as StepDraft;
    const place = (n: number): string => `walk:${step.slug}/${n}`;
    if (token.type === 'def') {
      for (const link of linksOf(token, line))
        links.push({ ...link, place: `walk:${step.slug}` });
      continue;
    }
    const options = optionList(token, line);
    if (options !== undefined) {
      optionIssues.push(...options.issues);
      const before = step.blocks.at(-1);
      if (before === undefined)
        optionIssues.push({
          code: 'option-list-orphan',
          line,
          message: `the option list starts step ${step.slug}: put the question before it`,
        });
      else if (before.options !== undefined)
        optionIssues.push({
          code: 'option-list-twice',
          line,
          message: `a second option list for block ${before.n} of step ${step.slug}`,
        });
      else step.blocks[before.n - 1] = { ...before, options: options.options };
      continue;
    }
    const kind = kindOf(token);
    const n = step.blocks.length + 1;
    const items = itemsOfTokens([{ token, line }]);
    optionIssues.push(...items.issues);
    step.blocks.push({
      n,
      kind,
      line,
      raw: token.raw.replace(/\n+$/, ''),
      text: plainText(token).trim(),
      html: hasHtml(token),
      items: items.items,
      rows: rowsOfTokens([{ token, line }]).rows,
      ...(items.options === undefined ? {} : { options: items.options }),
      ...(kind === 'diagram'
        ? { diagram: parseDiagram((token as Tokens.Code).text) }
        : {}),
    });
    if (kind !== 'diagram')
      for (const link of linksOf(token, line))
        links.push({ ...link, place: place(n) });
  }
  return {
    ...(title === undefined ? {} : { title }),
    extraTitles,
    steps: steps.map((step) => ({
      ...step,
      words: step.blocks.reduce(
        (sum, block) =>
          sum + (block.kind === 'diagram' ? 0 : countWords(block.text)),
        0,
      ),
    })),
    links,
    optionIssues,
  };
};
