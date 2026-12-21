import type { Tokens } from 'marked';

import {
  cellText,
  childLines,
  isOptionList,
  itemLines,
  lexLines,
  type LineToken,
} from './lex.js';
import { TASK_LINE, type ItemSettings } from './items.js';

/** A body row of a table (add-rows-and-diagram-parts D2): what `~r<n>` names. */
export interface TableRow {
  /** Its number among the body rows of all tables of its target, from 1. */
  readonly n: number;
  /** The text of its first cell; `''` when that is empty. */
  readonly name: string;
  /** Its cells as a reader sees them, joined by tabs (a comment's snapshot). */
  readonly text: string;
  /** Its 1-based line in the file. */
  readonly line: number;
}

/** The rows under a task of `tasks.md`. */
export interface TaskRows {
  readonly number: string;
  readonly rows: readonly TableRow[];
}

/** The table rows of a Markdown text and, in `tasks` mode, those under each task. */
export interface MarkdownRows {
  readonly rows: readonly TableRow[];
  readonly tasks: readonly TaskRows[];
}

const collect = (
  tokens: readonly LineToken[],
  into: TableRow[],
  tasks: TaskRows[] | undefined,
): void => {
  for (const { token, line } of tokens) {
    if (token.type === 'table') {
      // The header and the delimiter take a line each, then every row takes one.
      (token as Tokens.Table).rows.forEach((cells, i) => {
        const texts = cells.map(cellText);
        into.push({
          n: into.length + 1,
          name: (texts[0] ?? '').trim(),
          text: texts.join('\t'),
          line: line + 2 + i,
        });
      });
    } else if (token.type === 'blockquote') {
      const quote = token as Tokens.Blockquote;
      collect(childLines(quote.text, quote.tokens, line), into, tasks);
    } else if (token.type === 'list' && !isOptionList(token)) {
      for (const { item, line: at } of itemLines(token as Tokens.List, line)) {
        const task =
          tasks !== undefined && item.task ? TASK_LINE.exec(item.text) : null;
        const children = childLines(item.text, item.tokens, at);
        if (task === null) {
          collect(children, into, tasks);
          continue;
        }
        const own: TableRow[] = [];
        collect(children, own, tasks);
        tasks?.push({ number: task[1] ?? '', rows: own });
      }
    }
  }
};

/** The table rows of Markdown given as top-level tokens with their lines. */
export const rowsOfTokens = (
  tokens: readonly LineToken[],
  settings: Pick<ItemSettings, 'tasks'> = {},
): MarkdownRows => {
  const rows: TableRow[] = [];
  const tasks: TaskRows[] = [];
  collect(tokens, rows, settings.tasks === true ? tasks : undefined);
  return { rows, tasks };
};

/**
 * The body rows of every table of a Markdown text (add-rows-and-diagram-parts D2), counted on in document order from
 * table to table, tables in quotes and list items included (an option list holds none). A header row is no row. In
 * `tasks` mode the rows under a task are the task's: {@link taskRows}.
 */
export const tableRows = (
  markdown: string,
  settings: Pick<ItemSettings, 'tasks' | 'line'> = {},
): readonly TableRow[] => {
  const offset = (settings.line ?? 1) - 1;
  return rowsOfTokens(
    lexLines(markdown).map(({ token, line }) => ({
      token,
      line: line + offset,
    })),
    settings,
  ).rows;
};

/** The table rows under each task of `tasks.md`, each task's counted from 1. */
export const taskRows = (markdown: string): readonly TaskRows[] =>
  rowsOfTokens(lexLines(markdown), { tasks: true }).tasks;
