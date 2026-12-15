import { err, ok, type Result } from '../result.js';

/** The side of a diff a line number counts on. */
export type Side = 'new' | 'old';

/** Lines `first` to `last` (1-based, inclusive) on one side. */
export interface LineRange {
  readonly side: Side;
  readonly first: number;
  readonly last: number;
}

/** The OpenSpec documents a reference can name besides the delta specs. */
export type OpenSpecDocument = 'proposal' | 'design' | 'tasks';

/** A parsed reference (add-bundle-format D7), or the bundle as a whole (`bundle`, comment anchors only). */
export type Reference =
  | {
      readonly kind: 'patch';
      readonly path: string;
      readonly lines?: LineRange;
      readonly hunk?: number;
    }
  | { readonly kind: 'code'; readonly path: string; readonly lines?: LineRange }
  | {
      readonly kind: 'spec';
      readonly capability: string;
      readonly requirement?: string;
      readonly scenario?: string;
      /** A list item's path (D1 of add-list-items-and-quick-decisions): `[3, 1]` for `~3.1`. */
      readonly item?: readonly number[];
    }
  | {
      readonly kind: 'openspec';
      readonly document: OpenSpecDocument;
      readonly anchor?: string;
      readonly item?: readonly number[];
    }
  | {
      readonly kind: 'walk';
      readonly step: string;
      readonly block?: number;
      readonly node?: string;
      readonly item?: readonly number[];
    }
  | { readonly kind: 'asset'; readonly path: string }
  | { readonly kind: 'bundle' };

/** The kinds of a {@link Reference}. */
export type ReferenceKind = Reference['kind'];

/** Why a string is not a reference. */
export interface BadReference {
  readonly code: 'bad-reference';
  readonly reason: string;
}

/** The schemes of references. */
export const REFERENCE_SCHEMES = [
  'patch',
  'code',
  'spec',
  'openspec',
  'walk',
  'asset',
] as const;

/** The target of a comment on the change as a whole. */
export const BUNDLE_TARGET = 'bundle';

const SLUG = '[a-z0-9-]+';
const NUM = '[1-9][0-9]*';
const LINES = new RegExp(`^(old-)?L(${NUM})(?:-L(${NUM}))?$`);
const HUNK = new RegExp(`^hunk-(${NUM})$`);
const SLUG_ONLY = new RegExp(`^${SLUG}$`);
const NUM_ONLY = new RegExp(`^${NUM}$`);
const NODE_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;
const TASK_NUMBER = new RegExp(`^${NUM}(?:\\.${NUM})*$`);
/** The deepest list item a reference can name. */
export const MAX_ITEM_DEPTH = 6;
const ITEM_PATH = new RegExp(`~(${NUM}(?:\\.${NUM})*)$`);
const ITEM_NOWHERE =
  'items follow a block, an OpenSpec document, section or task, a requirement or a scenario';

const bad = (reason: string): Result<never, BadReference> =>
  err({ code: 'bad-reference', reason });

/** Whether a link destination is a reference (it starts with one of the schemes). */
export const isReference = (destination: string): boolean =>
  REFERENCE_SCHEMES.some((scheme) => destination.startsWith(`${scheme}:`));

/** Whether a link destination is an allowed external link: `https:`, `http:` or `mailto:`. */
export const isExternalLink = (destination: string): boolean =>
  /^(?:https?:\/\/|mailto:)/i.test(destination.trim());

/** What a link destination is: a reference, an allowed external link, or anything else (refused). */
export const classifyLink = (
  destination: string,
): 'reference' | 'external' | 'unsafe' =>
  isReference(destination)
    ? 'reference'
    : isExternalLink(destination)
      ? 'external'
      : 'unsafe';

const ENCODED: Readonly<Record<string, string>> = {
  '%': '%25',
  '#': '%23',
  '?': '%3F',
  ' ': '%20',
  '(': '%28',
  ')': '%29',
};

/** Percent-encodes the characters of a path that would break the grammar or a Markdown link. */
export const encodePath = (path: string): string => {
  const encoded = path.replace(/[%#? ()]/g, (c) => ENCODED[c] ?? c);
  // A path ending like an item path (`a~1`) keeps its `~` encoded, so it is not read as an item.
  return ITEM_PATH.test(encoded)
    ? encoded.replace(/~(?=[^~]*$)/, '%7E')
    : encoded;
};

/** Splits an item path (`~3.1`) off the end of a reference's body. */
const splitItem = (
  body: string,
): Result<readonly [string, readonly number[] | undefined], BadReference> => {
  const match = ITEM_PATH.exec(body);
  if (match === null)
    return body.includes('~')
      ? bad('an item is ~<n>[.<n>…], numbers from 1')
      : ok([body, undefined]);
  const item = (match[1] ?? '').split('.').map(Number);
  if (item.length > MAX_ITEM_DEPTH)
    return bad(`an item path has at most ${MAX_ITEM_DEPTH} levels`);
  return ok([body.slice(0, match.index), item]);
};

/** Refuses an item path where none can be (`patch:`, `code:`, `asset:`). */
const noItem = (body: string): Result<string, BadReference> =>
  ITEM_PATH.test(body) ? bad(ITEM_NOWHERE) : ok(body);

const decodePath = (raw: string): Result<string, BadReference> => {
  if (raw === '') return bad('no path');
  let path: string;
  try {
    path = decodeURIComponent(raw);
  } catch {
    return bad('broken percent-encoding in the path');
  }
  const segments = path.split('/');
  if (
    path.startsWith('/') ||
    segments.some((s) => s === '' || s === '.' || s === '..')
  )
    return bad('the path has an empty, "." or ".." segment');
  return ok(path);
};

const parseLines = (fragment: string): Result<LineRange, BadReference> => {
  const match = LINES.exec(fragment);
  if (match === null)
    return bad(
      `"#${fragment}" is not a line range (L<n> or L<n>-L<m>, old- for the old side)`,
    );
  const first = Number(match[2]);
  const last = match[3] === undefined ? first : Number(match[3]);
  if (first > last) return bad('first line after last');
  return ok({ side: match[1] === undefined ? 'new' : 'old', first, last });
};

const splitFragment = (body: string): readonly [string, string | undefined] => {
  const at = body.indexOf('#');
  return at === -1
    ? [body, undefined]
    : [body.slice(0, at), body.slice(at + 1)];
};

const parsePatch = (whole: string): Result<Reference, BadReference> => {
  const checked = noItem(whole);
  if (!checked.ok) return checked;
  const [rawPath, fragment] = splitFragment(checked.value);
  const path = decodePath(rawPath);
  if (!path.ok) return path;
  if (fragment === undefined) return ok({ kind: 'patch', path: path.value });
  const hunk = HUNK.exec(fragment);
  if (hunk !== null)
    return ok({ kind: 'patch', path: path.value, hunk: Number(hunk[1]) });
  const lines = parseLines(fragment);
  return lines.ok
    ? ok({ kind: 'patch', path: path.value, lines: lines.value })
    : lines;
};

const parseCode = (whole: string): Result<Reference, BadReference> => {
  const checked = noItem(whole);
  if (!checked.ok) return checked;
  const [rawPath, fragment] = splitFragment(checked.value);
  const path = decodePath(rawPath);
  if (!path.ok) return path;
  if (fragment === undefined) return ok({ kind: 'code', path: path.value });
  const lines = parseLines(fragment);
  return lines.ok
    ? ok({ kind: 'code', path: path.value, lines: lines.value })
    : lines;
};

const parseSpec = (whole: string): Result<Reference, BadReference> => {
  const split = splitItem(whole);
  if (!split.ok) return split;
  const [body, item] = split.value;
  const [capability, fragment] = splitFragment(body);
  if (!SLUG_ONLY.test(capability)) return bad('the capability is not a slug');
  if (fragment === undefined)
    return item === undefined
      ? ok({ kind: 'spec', capability })
      : bad(ITEM_NOWHERE);
  const withItem = item === undefined ? {} : { item };
  const [requirement, scenario, ...rest] = fragment.split('/');
  if (
    rest.length > 0 ||
    requirement === undefined ||
    !SLUG_ONLY.test(requirement)
  )
    return bad('expected #<requirement>[/<scenario>] as slugs');
  if (scenario === undefined)
    return ok({ kind: 'spec', capability, requirement, ...withItem });
  if (!SLUG_ONLY.test(scenario)) return bad('the scenario is not a slug');
  return ok({ kind: 'spec', capability, requirement, scenario, ...withItem });
};

const parseOpenSpec = (whole: string): Result<Reference, BadReference> => {
  const split = splitItem(whole);
  if (!split.ok) return split;
  const [body, item] = split.value;
  const withItem = item === undefined ? {} : { item };
  const [document, anchor] = splitFragment(body);
  if (document !== 'proposal' && document !== 'design' && document !== 'tasks')
    return bad('the document is one of proposal, design, tasks');
  if (anchor === undefined)
    return ok({ kind: 'openspec', document, ...withItem });
  if (!SLUG_ONLY.test(anchor) && !TASK_NUMBER.test(anchor))
    return bad('the anchor is a heading slug or a task number');
  return ok({ kind: 'openspec', document, anchor, ...withItem });
};

const parseWalk = (whole: string): Result<Reference, BadReference> => {
  const split = splitItem(whole);
  if (!split.ok) return split;
  const [body, item] = split.value;
  const [step, block, node, ...rest] = body.split('/');
  if (rest.length > 0 || step === undefined || !SLUG_ONLY.test(step))
    return bad('expected walk:<step>[/<block>[/<node> | ~<item>]]');
  if (block === undefined)
    return item === undefined ? ok({ kind: 'walk', step }) : bad(ITEM_NOWHERE);
  if (!NUM_ONLY.test(block)) return bad('the block is a number from 1');
  if (node === undefined)
    return ok({
      kind: 'walk',
      step,
      block: Number(block),
      ...(item === undefined ? {} : { item }),
    });
  if (item !== undefined) return bad(ITEM_NOWHERE);
  if (!NODE_ID.test(node)) return bad('the node is a Mermaid node id');
  return ok({ kind: 'walk', step, block: Number(block), node });
};

const parseAsset = (body: string): Result<Reference, BadReference> => {
  const checked = noItem(body);
  if (!checked.ok) return checked;
  const path = decodePath(checked.value);
  return path.ok ? ok({ kind: 'asset', path: path.value }) : path;
};

const PARSERS: Readonly<
  Record<
    (typeof REFERENCE_SCHEMES)[number],
    (body: string) => Result<Reference, BadReference>
  >
> = {
  patch: parsePatch,
  code: parseCode,
  spec: parseSpec,
  openspec: parseOpenSpec,
  walk: parseWalk,
  asset: parseAsset,
};

/** Parses a reference (`patch:src/a%20b.ts#L10-L24`), answering why when it is none. */
export const parseReference = (
  text: string,
): Result<Reference, BadReference> => {
  const colon = text.indexOf(':');
  const scheme = REFERENCE_SCHEMES.find((s) => s === text.slice(0, colon));
  if (colon === -1 || scheme === undefined)
    return bad(
      `not a reference: the scheme is one of ${REFERENCE_SCHEMES.join(', ')}`,
    );
  return PARSERS[scheme](text.slice(colon + 1));
};

/** Parses a comment target: a reference, or `bundle` for the change as a whole. */
export const parseTarget = (text: string): Result<Reference, BadReference> =>
  text === BUNDLE_TARGET ? ok({ kind: 'bundle' }) : parseReference(text);

const formatLines = (lines: LineRange): string =>
  `${lines.side === 'old' ? 'old-' : ''}L${lines.first}${lines.last === lines.first ? '' : `-L${lines.last}`}`;

/** Writes an item path: `~3.1`, or nothing. */
export const formatItem = (item: readonly number[] | undefined): string =>
  item === undefined || item.length === 0 ? '' : `~${item.join('.')}`;

/** Writes a reference in its one canonical form (`#L5-L5` becomes `#L5`, paths percent-encoded). */
export const formatReference = (reference: Reference): string => {
  switch (reference.kind) {
    case 'patch':
      return `patch:${encodePath(reference.path)}${
        reference.hunk !== undefined
          ? `#hunk-${reference.hunk}`
          : reference.lines !== undefined
            ? `#${formatLines(reference.lines)}`
            : ''
      }`;
    case 'code':
      return `code:${encodePath(reference.path)}${reference.lines === undefined ? '' : `#${formatLines(reference.lines)}`}`;
    case 'spec':
      return `spec:${reference.capability}${reference.requirement === undefined ? '' : `#${reference.requirement}`}${
        reference.scenario === undefined ? '' : `/${reference.scenario}`
      }${formatItem(reference.item)}`;
    case 'openspec':
      return `openspec:${reference.document}${reference.anchor === undefined ? '' : `#${reference.anchor}`}${formatItem(reference.item)}`;
    case 'walk':
      return `walk:${reference.step}${reference.block === undefined ? '' : `/${reference.block}`}${
        reference.node === undefined ? '' : `/${reference.node}`
      }${formatItem(reference.item)}`;
    case 'asset':
      return `asset:${encodePath(reference.path)}`;
    case 'bundle':
      return BUNDLE_TARGET;
  }
};
