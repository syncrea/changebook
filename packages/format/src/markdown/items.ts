import type { Token, Tokens } from 'marked';

import { MAX_ITEM_DEPTH } from '../references/parse.js';
import { slug } from '../slug.js';
import {
  isOptionItem,
  isOptionList,
  lexLines,
  linksOf,
  OPTION_MARKER,
  plainText,
  type LineToken,
} from './lex.js';

/** One possible answer of a quick decision (add-list-items-and-quick-decisions D4). */
export interface Option {
  /** The slug of its words, unique within its list. */
  readonly id: string;
  /** Its words, as a reader sees them. */
  readonly label: string;
  /** Marked `(*)`: the author recommends it (never a pick). */
  readonly recommended?: boolean;
}

/** A list item (D2): its path among the items of its target, its reader's text, its line, its own items and options. */
export interface ListItem {
  /** `[3, 1]` for `~3.1`. */
  readonly path: readonly number[];
  /** What a reader sees of it, nested items included, option lists left out (a comment's snapshot). */
  readonly text: string;
  /** Its 1-based line in the file. */
  readonly line: number;
  /** The items nested in it. */
  readonly items: readonly ListItem[];
  /** The options of an option list nested in it: it is a decision. */
  readonly options?: readonly Option[];
}

/** What can be wrong with an option list (bundle-checks, D5). */
export type OptionIssueCode =
  | 'option-list-mixed'
  | 'option-list-orphan'
  | 'option-list-twice'
  | 'option-count'
  | 'option-duplicate'
  | 'option-text'
  | 'option-marked'
  | 'option-recommended';

/** A problem of an option list, at a line of the file. */
export interface OptionIssue {
  readonly code: OptionIssueCode;
  readonly line: number;
  readonly message: string;
}

/** The options of an option list, and what is wrong with them. */
export interface OptionList {
  readonly options: readonly Option[];
  readonly issues: readonly OptionIssue[];
}

/** The items and options under a task of `tasks.md`. */
export interface TaskItems {
  readonly number: string;
  readonly line: number;
  readonly items: readonly ListItem[];
  readonly options?: readonly Option[];
}

/** The items of a Markdown text (D2), the options of the text itself (a top-level option list), and the issues. */
export interface MarkdownItems {
  readonly items: readonly ListItem[];
  readonly options?: readonly Option[];
  readonly issues: readonly OptionIssue[];
  /** In `tasks.md` mode: the items under each task (task lines are never items). */
  readonly tasks: readonly TaskItems[];
}

/** How to read items. */
export interface ItemSettings {
  /** `tasks.md`: task lines (`- [ ] 2.3 …`) are not items; what is nested under one is the task's. */
  readonly tasks?: boolean;
  /** Whether the text can have options; when not (a scenario), an option list is an orphan. Default true. */
  readonly options?: boolean;
  /** The file line of the text's first line. Default 1. */
  readonly line?: number;
}

/** The most options of one list, the fewest, and the longest option. */
export const OPTION_LIMITS = { min: 2, max: 6, chars: 80 } as const;

const TASK_LINE = /^(\d+(?:\.\d+)*)\.?\s+\S/;

const newlines = (text: string): number => (text.match(/\n/g) ?? []).length;

/** The children of a container (a list item's or a quote's blocks) with their lines, found in its text. */
const childLines = (
  text: string,
  children: readonly Token[],
  line: number,
): readonly LineToken[] => {
  let cursor = 0;
  return children.map((token) => {
    const at = token.raw === '' ? -1 : text.indexOf(token.raw, cursor);
    if (at === -1)
      return { token, line: line + newlines(text.slice(0, cursor)) };
    cursor = at + token.raw.length;
    return { token, line: line + newlines(text.slice(0, at)) };
  });
};

/** The items of a list with their lines. */
const itemLines = (
  list: Tokens.List,
  line: number,
): readonly { readonly item: Tokens.ListItem; readonly line: number }[] => {
  let cursor = 0;
  return list.items.map((item) => {
    const at = list.raw.indexOf(item.raw, cursor);
    if (at !== -1) cursor = at + item.raw.length;
    return {
      item,
      line: line + newlines(list.raw.slice(0, at === -1 ? cursor : at)),
    };
  });
};

const issue = (
  code: OptionIssueCode,
  line: number,
  message: string,
): OptionIssue => ({ code, line, message });

/** The words of an option: the item's text without its marker. */
const optionWords = (item: Tokens.ListItem): string =>
  item.tokens
    .filter((t) => t.type !== 'list')
    .map(plainText)
    .join('\n')
    .trim()
    .replace(/^\((?: |\*|[xX])\)\s*/, '');

/** Whether a list holds some option items and some others (`option-list-mixed`). */
export const isMixedOptionList = (token: Token): boolean =>
  token.type === 'list' &&
  !(token as Tokens.List).ordered &&
  (token as Tokens.List).items.some(isOptionItem) &&
  !isOptionList(token);

/**
 * The options of an option list (D4): a bullet list whose every item is one line `( ) <words>` or `(*) <words>`.
 * Answers the options (id, label, `recommended` for `(*)`) and what is wrong with them (D5), or `undefined` when
 * the token is not an option list.
 */
export const optionList = (token: Token, line = 1): OptionList | undefined => {
  if (!isOptionList(token)) return undefined;
  const issues: OptionIssue[] = [];
  const options: Option[] = [];
  const seen = new Set<string>();
  let recommended = 0;
  for (const { item, line: at } of itemLines(token, line)) {
    const marker = OPTION_MARKER.exec(item.text)?.[0] ?? '( )';
    const words = optionWords(item);
    if (/x/i.test(marker))
      issues.push(
        issue(
          'option-marked',
          at,
          'an option is never pre-picked: write ( ) instead of (x)',
        ),
      );
    const star = marker.includes('*');
    if (star) recommended++;
    if (words === '')
      issues.push(issue('option-text', at, 'an option has no words'));
    else if (words.length > OPTION_LIMITS.chars)
      issues.push(
        issue(
          'option-text',
          at,
          `an option has ${words.length} characters, over ${OPTION_LIMITS.chars}`,
        ),
      );
    if (words.includes('\n'))
      issues.push(issue('option-text', at, 'an option is one line'));
    if (item.tokens.some((t) => t.type === 'list'))
      issues.push(issue('option-text', at, 'an option has no nested list'));
    if (linksOf(item, at).length > 0)
      issues.push(
        issue('option-text', at, 'an option has no link and no image'),
      );
    const id = slug(words);
    if (seen.has(id))
      issues.push(
        issue('option-duplicate', at, `two options have the id ${id}`),
      );
    seen.add(id);
    options.push({ id, label: words, ...(star ? { recommended: true } : {}) });
  }
  if (options.length < OPTION_LIMITS.min || options.length > OPTION_LIMITS.max)
    issues.push(
      issue(
        'option-count',
        line,
        `an option list has ${options.length} option(s); give ${OPTION_LIMITS.min} to ${OPTION_LIMITS.max}`,
      ),
    );
  if (recommended > 1)
    issues.push(
      issue(
        'option-recommended',
        line,
        `${recommended} options are marked (*); recommend at most one`,
      ),
    );
  return { options, issues };
};

interface Collector {
  count: number;
  readonly items: ListItem[];
  options?: readonly Option[];
}

interface Walk {
  readonly settings: ItemSettings;
  readonly issues: OptionIssue[];
  readonly tasks: TaskItems[];
}

const collector = (): Collector => ({ count: 0, items: [] });

const ownOptions = (into: Collector): { options?: readonly Option[] } =>
  into.options === undefined ? {} : { options: into.options };

/** Collects the items of a body into `into`, numbering on from its count (a quote's lists count on). */
const collect = (
  tokens: readonly LineToken[],
  path: readonly number[],
  into: Collector,
  walk: Walk,
): void => {
  for (const { token, line } of tokens) {
    if (token.type === 'blockquote') {
      const quote = token as Tokens.Blockquote;
      collect(childLines(quote.text, quote.tokens, line), path, into, walk);
      continue;
    }
    if (token.type !== 'list') continue;
    const options = optionList(token, line);
    if (options !== undefined) {
      walk.issues.push(...options.issues);
      if (walk.settings.options === false)
        walk.issues.push(
          issue(
            'option-list-orphan',
            line,
            'a scenario has no options: its items are its steps',
          ),
        );
      else if (into.options !== undefined)
        walk.issues.push(
          issue(
            'option-list-twice',
            line,
            'a second option list for the same question',
          ),
        );
      else into.options = options.options;
      continue;
    }
    if (isMixedOptionList(token))
      walk.issues.push(
        issue(
          'option-list-mixed',
          line,
          'some items of this list are options ( ) and some are not; make all or none options',
        ),
      );
    if (path.length >= MAX_ITEM_DEPTH) continue;
    for (const { item, line: at } of itemLines(token as Tokens.List, line)) {
      const children = childLines(item.text, item.tokens, at);
      const task =
        walk.settings.tasks === true && item.task
          ? TASK_LINE.exec(item.text)
          : null;
      const own = collector();
      if (task !== null) {
        collect(children, [], own, walk);
        walk.tasks.push({
          number: task[1] ?? '',
          line: at,
          items: own.items,
          ...ownOptions(own),
        });
        continue;
      }
      into.count++;
      const itemPath = [...path, into.count];
      collect(children, itemPath, own, walk);
      into.items.push({
        path: itemPath,
        text: plainText(item).trim(),
        line: at,
        items: own.items,
        ...ownOptions(own),
      });
    }
  }
};

/** The items (D2) of Markdown given as top-level tokens with their lines. */
export const itemsOfTokens = (
  tokens: readonly LineToken[],
  settings: ItemSettings = {},
): MarkdownItems => {
  const walk: Walk = { settings, issues: [], tasks: [] };
  const into = collector();
  collect(tokens, [], into, walk);
  return {
    items: into.items,
    ...ownOptions(into),
    issues: walk.issues,
    tasks: walk.tasks,
  };
};

/**
 * The list items of a Markdown text as a tree (add-list-items-and-quick-decisions D2): top-level items numbered on
 * through the whole text (a quote's lists too), nested ones inside their parent, by position; option lists are
 * options, never items; in `tasks` mode task lines are not items either.
 */
export const listItems = (
  markdown: string,
  settings: ItemSettings = {},
): MarkdownItems => {
  const offset = (settings.line ?? 1) - 1;
  return itemsOfTokens(
    lexLines(markdown).map(({ token, line }) => ({
      token,
      line: line + offset,
    })),
    settings,
  );
};

/** Every item of a tree, parents before their children, in document order. */
export const flatItems = (items: readonly ListItem[]): readonly ListItem[] =>
  items.flatMap((item) => [item, ...flatItems(item.items)]);

/** The item at a path, if there is one. */
export const itemAt = (
  items: readonly ListItem[],
  path: readonly number[],
): ListItem | undefined => {
  const [first, ...rest] = path;
  const item = first === undefined ? undefined : items[first - 1];
  return item === undefined || rest.length === 0
    ? item
    : itemAt(item.items, rest);
};

/** Writes an item path for people: `3.1`. */
export const itemNumber = (path: readonly number[]): string => path.join('.');
