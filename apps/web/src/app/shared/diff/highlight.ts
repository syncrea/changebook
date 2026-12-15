import type { HLJSApi, LanguageFn } from 'highlight.js';

/** A run of code text and the classes that colour it (`''` for plain text). */
export type CodeToken = readonly [text: string, classes: string];

/** One line of code as coloured runs. */
export type CodeLine = readonly CodeToken[];

/** Files over this many lines are not coloured (add-web D6). */
export const MAX_HIGHLIGHT_LINES = 5000;

type LanguageLoader = () => Promise<{ default: LanguageFn }>;

/**
 * The fixed set of languages (add-web D6), each its own lazily loaded chunk, by the name highlight.js knows them
 * under.
 */
const LANGUAGES: Readonly<Record<string, LanguageLoader>> = {
  typescript: () => import('highlight.js/lib/languages/typescript'),
  javascript: () => import('highlight.js/lib/languages/javascript'),
  json: () => import('highlight.js/lib/languages/json'),
  css: () => import('highlight.js/lib/languages/css'),
  scss: () => import('highlight.js/lib/languages/scss'),
  xml: () => import('highlight.js/lib/languages/xml'),
  markdown: () => import('highlight.js/lib/languages/markdown'),
  yaml: () => import('highlight.js/lib/languages/yaml'),
  bash: () => import('highlight.js/lib/languages/bash'),
  python: () => import('highlight.js/lib/languages/python'),
  go: () => import('highlight.js/lib/languages/go'),
  rust: () => import('highlight.js/lib/languages/rust'),
  java: () => import('highlight.js/lib/languages/java'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'),
  csharp: () => import('highlight.js/lib/languages/csharp'),
  cpp: () => import('highlight.js/lib/languages/cpp'),
  ruby: () => import('highlight.js/lib/languages/ruby'),
  php: () => import('highlight.js/lib/languages/php'),
  sql: () => import('highlight.js/lib/languages/sql'),
  dockerfile: () => import('highlight.js/lib/languages/dockerfile'),
  ini: () => import('highlight.js/lib/languages/ini'),
};

const BY_EXTENSION: Readonly<Record<string, string>> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  css: 'css',
  scss: 'scss',
  html: 'xml',
  htm: 'xml',
  xml: 'xml',
  svg: 'xml',
  md: 'markdown',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  py: 'python',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  cs: 'csharp',
  c: 'cpp',
  h: 'cpp',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  rb: 'ruby',
  php: 'php',
  sql: 'sql',
  toml: 'ini',
  ini: 'ini',
};

/** The language of a file by its name, or undefined when the file is not coloured. */
export const languageOf = (path: string): string | undefined => {
  const name = path.split('/').at(-1) ?? '';
  if (name === 'Dockerfile' || name.startsWith('Dockerfile.'))
    return 'dockerfile';
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? undefined : BY_EXTENSION[name.slice(dot + 1).toLowerCase()];
};

/**
 * highlight.js scopes to the six syntax tokens of DESIGN.md (`text-syn-*`), most specific first. Scopes not
 * listed stay plain ink, which keeps the colouring quiet.
 */
const SCOPE_CLASSES: readonly (readonly [scope: string, classes: string])[] = [
  ['hljs-title function_', 'text-syn-fn'],
  ['hljs-title class_', 'text-syn-type'],
  ['hljs-keyword', 'text-syn-kw'],
  ['hljs-tag', 'text-syn-kw'],
  ['hljs-name', 'text-syn-kw'],
  ['hljs-selector-tag', 'text-syn-kw'],
  ['hljs-meta', 'text-syn-com'],
  ['hljs-built_in', 'text-syn-type'],
  ['hljs-type', 'text-syn-type'],
  ['hljs-attr', 'text-syn-type'],
  ['hljs-attribute', 'text-syn-type'],
  ['hljs-selector-class', 'text-syn-type'],
  ['hljs-literal', 'text-syn-num'],
  ['hljs-number', 'text-syn-num'],
  ['hljs-string', 'text-syn-str'],
  ['hljs-regexp', 'text-syn-str'],
  ['hljs-symbol', 'text-syn-str'],
  ['hljs-comment', 'text-syn-com italic'],
  ['hljs-doc', 'text-syn-com italic'],
  ['hljs-quote', 'text-syn-com italic'],
  ['hljs-title', 'text-syn-fn'],
  ['hljs-property', 'text-syn-fn'],
  ['hljs-section', 'text-syn-fn'],
];

const classesOf = (hljsClass: string): string =>
  SCOPE_CLASSES.find(([scope]) => hljsClass.startsWith(scope))?.[1] ?? '';

const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#x27;': "'",
  '&#39;': "'",
};

const unescape = (text: string): string =>
  text.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (e) => ENTITIES[e] ?? e);

const TAG = /<span class="([^"]*)">|<\/span>/g;

/**
 * Splits highlight.js's HTML of a whole file into coloured runs per line, carrying the scopes open across a line
 * break (a block comment, a template string) into the next line. The HTML is read as data, never inserted.
 */
export const tokensByLine = (html: string): readonly CodeLine[] => {
  const lines: CodeToken[][] = [[]];
  const open: string[] = [];
  const push = (text: string): void => {
    const parts = unescape(text).split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part !== '') lines.at(-1)?.push([part, open.at(-1) ?? '']);
    });
  };
  let at = 0;
  for (const match of html.matchAll(TAG)) {
    push(html.slice(at, match.index));
    at = match.index + match[0].length;
    if (match[1] === undefined) open.pop();
    else open.push(classesOf(match[1]) || (open.at(-1) ?? ''));
  }
  push(html.slice(at));
  return lines;
};

let core: Promise<HLJSApi> | undefined;
const registered = new Map<string, Promise<boolean>>();

const loadCore = (): Promise<HLJSApi> => {
  core ??= import('highlight.js/lib/core').then((m) => m.default);
  return core;
};

const loadLanguage = (hljs: HLJSApi, language: string): Promise<boolean> => {
  let done = registered.get(language);
  if (done === undefined) {
    const loader = LANGUAGES[language];
    done =
      loader === undefined
        ? Promise.resolve(false)
        : loader().then(
            (m) => {
              hljs.registerLanguage(language, m.default);
              return true;
            },
            () => false,
          );
    registered.set(language, done);
  }
  return done;
};

/**
 * Colours a file's text line by line with highlight.js, loading its core and the file's language on first use.
 * Null when the file is not coloured (unknown language, over {@link MAX_HIGHLIGHT_LINES} lines, a failed load).
 */
export const highlightLines = async (
  text: string,
  path: string,
): Promise<readonly CodeLine[] | null> => {
  const language = languageOf(path);
  if (language === undefined) return null;
  let breaks = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1))
    if (++breaks >= MAX_HIGHLIGHT_LINES) return null;
  const hljs = await loadCore();
  if (!(await loadLanguage(hljs, language))) return null;
  const html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
  return tokensByLine(html);
};
