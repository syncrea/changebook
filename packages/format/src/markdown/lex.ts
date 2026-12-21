import { Lexer, type Token, type Tokens } from 'marked';

/** A top-level Markdown token with its 1-based start line. */
export interface LineToken {
  readonly token: Token;
  readonly line: number;
}

/** A link or image found in Markdown, with its line. */
export interface MarkdownLink {
  readonly destination: string;
  readonly text: string;
  readonly image: boolean;
  readonly line: number;
}

/** Lexes Markdown (CommonMark with GFM tables and task lists) into top-level tokens with their lines. */
export const lexLines = (text: string): readonly LineToken[] => {
  const tokens = Lexer.lex(text, { gfm: true });
  let line = 1;
  return tokens.map((token) => {
    const start = line;
    line += (token.raw.match(/\n/g) ?? []).length;
    return { token, line: start };
  });
};

const newlines = (text: string): number => (text.match(/\n/g) ?? []).length;

/** The children of a container (a list item's or a quote's blocks) with their lines, found in its text. */
export const childLines = (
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
export const itemLines = (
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

const childrenOf = (token: Token): readonly Token[] => {
  const children: Token[] = [];
  if ('tokens' in token && Array.isArray(token.tokens))
    children.push(...(token.tokens as Token[]));
  if (token.type === 'list')
    for (const item of (token as Tokens.List).items) children.push(item);
  if (token.type === 'table') {
    const table = token as Tokens.Table;
    for (const cell of table.header) children.push(...cell.tokens);
    for (const row of table.rows)
      for (const cell of row) children.push(...cell.tokens);
  }
  return children;
};

/** Every link and image in a token tree, in order, with lines counted from `line` (the token's first line). */
export const linksOf = (
  token: Token,
  line: number,
): readonly MarkdownLink[] => {
  const found: MarkdownLink[] = [];
  let cursor = 0;
  const visit = (t: Token): void => {
    if (t.type === 'link' || t.type === 'image') {
      const link = t as Tokens.Link | Tokens.Image;
      const at = token.raw.indexOf(t.raw, cursor);
      if (at !== -1) cursor = at + t.raw.length;
      const offset =
        at === -1 ? 0 : (token.raw.slice(0, at).match(/\n/g) ?? []).length;
      found.push({
        destination: link.href,
        text: link.text,
        image: t.type === 'image',
        line: line + offset,
      });
      if (t.type === 'image') return;
    }
    for (const child of childrenOf(t)) visit(child);
  };
  if (token.type === 'def') {
    const def = token as Tokens.Def;
    return [{ destination: def.href, text: def.tag, image: false, line }];
  }
  visit(token);
  return found;
};

/**
 * The start of an option (add-list-items-and-quick-decisions D4) in a list item's source text: `( )`, `(*)` (also
 * escaped, `(\\*)`, as Prettier writes it) or `(x)` (a mistake the checks warn about).
 */
export const OPTION_MARKER = /^\((?: |\*|\\\*|[xX])\)(?=\s|$)/;

/** Whether a list item starts with an option marker. */
export const isOptionItem = (item: Tokens.ListItem): boolean =>
  !item.task && OPTION_MARKER.test(item.text);

/** Whether a token is an option list: a bullet list whose every item starts with an option marker. */
export const isOptionList = (token: Token): token is Tokens.List =>
  token.type === 'list' &&
  !(token as Tokens.List).ordered &&
  (token as Tokens.List).items.length > 0 &&
  (token as Tokens.List).items.every(isOptionItem);

/** Whether a token tree holds raw HTML (shown as text by the web). */
export const hasHtml = (token: Token): boolean =>
  token.type === 'html' || childrenOf(token).some(hasHtml);

/** The text a reader sees of a table's cell. */
export const cellText = (cell: Tokens.TableCell): string =>
  cell.tokens.map(plainText).join('');

/** The text a reader sees of a token tree: Markdown syntax removed, blocks on their own lines, option lists left out. */
export const plainText = (token: Token): string => {
  switch (token.type) {
    case 'space':
    case 'def':
    case 'hr':
      return '';
    case 'code':
      return (token as Tokens.Code).text;
    case 'br':
      return '\n';
    case 'checkbox':
      return '';
    case 'image':
      return (token as Tokens.Image).text;
    case 'html':
      return token.raw.trim();
    case 'list':
      return isOptionList(token)
        ? ''
        : (token as Tokens.List).items.map(plainText).join('\n');
    case 'table': {
      const table = token as Tokens.Table;
      const row = (cells: readonly Tokens.TableCell[]): string =>
        cells.map(cellText).join('\t');
      return [row(table.header), ...table.rows.map(row)].join('\n');
    }
    default: {
      const children = childrenOf(token);
      if (children.length > 0) {
        const block = ['blockquote', 'list_item'].includes(token.type);
        return children
          .map(plainText)
          .filter((part) => !block || part !== '')
          .join(block ? '\n' : '');
      }
      return 'text' in token && typeof token.text === 'string'
        ? token.text
        : '';
    }
  }
};
