import {
  FILE_TARGET_KINDS,
  formatReference,
  indexBundle,
  readTarget,
  targetsOf,
  textOf,
  type IndexedBundle,
  type Option,
  type Target,
} from '@changebook/format';
import { readBundleFolder } from '@changebook/format/archive';

import { readBundleRecord, type BundleFolder } from '../lib/bundle-folder.js';
import { showFile } from '../lib/context-files.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { resolveCommit } from '../lib/git.js';

/** The kinds `refs` lists by. */
export const REF_KINDS = ['patch', 'code', 'spec', 'openspec', 'walk'] as const;
export type RefKind = (typeof REF_KINDS)[number];

/** The options of `changebook refs`. */
export interface RefsOptions {
  readonly file?: string;
  /** Also the runs of deleted lines. */
  readonly old?: boolean;
  readonly json?: boolean;
  /** Also the list items, table rows, messages and notes ({@link ITEM_KINDS}): there can be many. */
  readonly items?: boolean;
  /** With `code` and `file`: only the lines that contain this text (add-plan-phase D5). */
  readonly match?: string;
}

/** The kinds listed only with `--items` (add-list-items-and-quick-decisions D10, add-rows-and-diagram-parts D11). */
const ITEM_KINDS: readonly Target['kind'][] = [
  'item',
  'row',
  'message',
  'note',
];

/** A target as `refs` prints it. */
export interface RefLine {
  readonly ref: string;
  readonly kind: Target['kind'];
  readonly label: string;
  /** The options of a decision. */
  readonly options?: readonly Option[];
}

const EXCERPT = 60;
const excerpt = (text: string): string => {
  const line = (text.split('\n').find((l) => l.trim() !== '') ?? '').trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT - 1)}…` : line;
};

/** A decision's options as `refs` prints them: `Yes, refuse it | No, warn only (*)`. */
export const optionsText = (options: readonly Option[]): string =>
  options
    .map((o) => `${o.label}${o.recommended === true ? ' (*)' : ''}`)
    .join(' | ');

const plainLabel = (target: Target): string => {
  if (target.kind === 'diff-lines')
    return `${target.lines?.side === 'old' ? 'deleted' : 'added'}: ${excerpt(target.text)}`;
  if (target.kind === 'block' || target.kind === 'item')
    return `${target.label}: ${excerpt(target.text)}`;
  return target.label;
};

/**
 * A target's label for an agent: the first line of a run of lines, the start of a block or item; a decision with
 * its options.
 */
export const refLabel = (target: Target): string =>
  target.options === undefined
    ? plainLabel(target)
    : `${plainLabel(target)} · decision: ${optionsText(target.options)}`;

/**
 * Every target of a bundle folder with its text, in the index's order: the skeleton stores the targets that are not
 * files with theirs; a file target's text is read from the folder's parts (lean-version-index D2).
 */
export const targetsWithText = ({
  index,
  parts,
}: IndexedBundle): readonly Target[] =>
  targetsOf(index).map((location) => {
    if ('text' in location) return location as Target;
    if (!FILE_TARGET_KINDS.includes(location.kind))
      return { ...location, text: '' };
    const read = readTarget(index, parts, location.ref);
    return read.ok ? read.value : { ...location, text: '' };
  });

/** The targets `refs` lists (D6): by kind and file, runs of deleted lines only with `old`, list items, rows, messages and notes only with `items`. */
export const selectTargets = (
  targets: readonly Target[],
  kind: RefKind | undefined,
  options: RefsOptions,
): readonly RefLine[] =>
  targets
    .filter((t) => t.kind !== 'bundle' && t.kind !== 'asset')
    .filter((t) => kind === undefined || t.ref.startsWith(`${kind}:`))
    .filter((t) => options.file === undefined || t.path === options.file)
    .filter(
      (t) =>
        options.old === true ||
        !(t.kind === 'diff-lines' && t.lines?.side === 'old'),
    )
    .filter((t) => options.items === true || !ITEM_KINDS.includes(t.kind))
    .map((t) => ({
      ref: t.ref,
      kind: t.kind,
      label: refLabel(t),
      ...(t.options === undefined ? {} : { options: t.options }),
    }));

/**
 * Every line of a file as a `code:` reference with its text (add-plan-phase D5), only those that contain `match`
 * when it is given; the whole file's reference first when no `match` narrows the list.
 */
export const fileLines = (
  path: string,
  content: string,
  match?: string,
): readonly RefLine[] => {
  const lines = content.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const picked = lines.flatMap((line, i) =>
    match !== undefined && !line.includes(match)
      ? []
      : [
          {
            ref: formatReference({
              kind: 'code',
              path,
              lines: { first: i + 1, last: i + 1, side: 'new' },
            }),
            kind: 'file-lines' as const,
            label: excerpt(line.replace(/\r$/, '')),
          },
        ],
  );
  return match === undefined
    ? [
        {
          ref: formatReference({ kind: 'code', path }),
          kind: 'file',
          label: path,
        },
        ...picked,
      ]
    : picked;
};

/** The lines of any file at the bundle's head, touched or not (`refs code --file <path>`). */
const linesAtHead = async (
  ctx: Context,
  folder: BundleFolder,
  path: string,
  match: string | undefined,
): Promise<readonly RefLine[]> => {
  const record = await readBundleRecord(folder.dir);
  const head = await resolveCommit(
    ctx,
    folder.root,
    typeof record['head'] === 'string' ? record['head'] : 'HEAD',
  );
  const bytes = await showFile(ctx, folder.root, head, path);
  if (bytes === undefined)
    return fail(
      EXIT.usage,
      `${path} is not in the repository at ${head.slice(0, 7)} (the bundle's head)`,
    );
  if (bytes.includes(0))
    return fail(EXIT.usage, `${path} is binary: it has no lines to link`);
  return fileLines(path, textOf(bytes), match);
};

/** `changebook refs [<kind>] [--file <path>] [--match <text>] [--old] [--items] [--json]` (D6). */
export const refs = async (
  ctx: Context,
  folder: BundleFolder,
  kind: string | undefined,
  options: RefsOptions,
): Promise<void> => {
  if (kind !== undefined && !(REF_KINDS as readonly string[]).includes(kind))
    fail(
      EXIT.usage,
      `${kind} is no kind of reference (${REF_KINDS.join(', ')})`,
    );
  if (
    options.match !== undefined &&
    (kind !== 'code' || options.file === undefined)
  )
    fail(EXIT.usage, '--match goes with `refs code --file <path>`');
  const lines =
    kind === 'code' && options.file !== undefined
      ? await linesAtHead(ctx, folder, options.file, options.match)
      : selectTargets(
          targetsWithText(indexBundle(await readBundleFolder(folder.dir))),
          kind as RefKind | undefined,
          options,
        );
  if (options.json === true) {
    ctx.out(JSON.stringify(lines, null, 2));
    return;
  }
  const width = Math.min(
    60,
    Math.max(0, ...lines.map((line) => line.ref.length)),
  );
  for (const line of lines) ctx.out(`${line.ref.padEnd(width)}  ${line.label}`);
};
