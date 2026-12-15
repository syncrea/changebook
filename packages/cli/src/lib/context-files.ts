import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import {
  CONTEXT_FOLDER,
  contextPath,
  indexBundle,
  LIMITS,
  parseReference,
  type Finding,
} from '@changebook/format';
import { readBundleFolder } from '@changebook/format/archive';

import { readBundleRecord, type BundleFolder } from './bundle-folder.js';
import type { Context } from './context.js';
import { gitBytes, GitError, tryGit } from './git.js';

/** Why a referenced file could not be bundled for context. */
export type ContextProblem = 'missing' | 'binary' | 'too-large';

/** What a sync of `files/context/` did (add-plan-phase D5). */
export interface ContextSync {
  /** The commit the files were copied from (the bundle's head). */
  readonly head: string;
  /** The paths bundled for context now, sorted. */
  readonly files: readonly string[];
  /** The referenced paths that could not be bundled, and why. */
  readonly problems: ReadonlyMap<string, ContextProblem>;
}

const COMMIT = /^[0-9a-f]{40}$/;

/** The paths `code:` references name in the walkthrough and the OpenSpec documents. */
const codePaths = (refs: readonly { readonly ref: string }[]): Set<string> => {
  const paths = new Set<string>();
  for (const use of refs) {
    const parsed = parseReference(use.ref);
    if (parsed.ok && parsed.value.kind === 'code') paths.add(parsed.value.path);
  }
  return paths;
};

/** A file at a commit, or `undefined` when the commit does not hold it. */
export const showFile = async (
  ctx: Context,
  root: string,
  head: string,
  path: string,
): Promise<Buffer | undefined> => {
  const kind = await tryGit(ctx, root, ['cat-file', '-t', `${head}:${path}`]);
  if (kind !== 'blob') return undefined;
  try {
    return await gitBytes(ctx, root, ['show', `${head}:${path}`]);
  } catch (error) {
    if (error instanceof GitError) return undefined;
    throw error;
  }
};

/** The one line `check`, `publish`, `pack` and `add-patch` print: `context: 3 files (src/guard.ts, …)`. */
export const contextLine = (files: readonly string[]): string => {
  const shown = files.slice(0, 3).join(', ');
  const more = files.length > 3 ? ', …' : '';
  return `context: ${files.length} file${files.length === 1 ? '' : 's'}${files.length === 0 ? '' : ` (${shown}${more})`}`;
};

/**
 * Brings `files/context/` in line with the bundle's `code:` references (add-plan-phase D5): every referenced path
 * the patch does not touch is copied from git at the bundle's head (text within the file size limit), every other
 * copy is removed. Prints {@link contextLine} when the bundle holds context files or held some before. A format 1
 * bundle holds no context files, so it is left alone.
 */
export const syncContext = async (
  ctx: Context,
  folder: BundleFolder,
  print: (text: string) => void,
): Promise<ContextSync> => {
  const record = await readBundleRecord(folder.dir);
  const head =
    typeof record['head'] === 'string' && COMMIT.test(record['head'])
      ? record['head']
      : undefined;
  const files = await readBundleFolder(folder.dir);
  const before = [...files.keys()].filter((path) =>
    path.startsWith(CONTEXT_FOLDER),
  );
  if (head === undefined || record['format'] === 1)
    return { head: head ?? '', files: [], problems: new Map() };
  const { index } = indexBundle(files);
  const touched = new Set(
    index.files.flatMap((file) =>
      file.oldPath === undefined ? [file.path] : [file.path, file.oldPath],
    ),
  );
  const wanted = [...codePaths(index.refs)]
    .filter((path) => !touched.has(path))
    .sort();
  const copies = new Map<string, Buffer>();
  const problems = new Map<string, ContextProblem>();
  for (const path of wanted) {
    const bytes = await showFile(ctx, folder.root, head, path);
    if (bytes === undefined) problems.set(path, 'missing');
    else if (bytes.includes(0)) problems.set(path, 'binary');
    else if (bytes.length > LIMITS.fileBytes) problems.set(path, 'too-large');
    else copies.set(path, bytes);
  }
  await rm(join(folder.dir, CONTEXT_FOLDER), { recursive: true, force: true });
  for (const [path, bytes] of copies) {
    const target = join(folder.dir, contextPath(path));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  }
  const bundled = [...copies.keys()];
  if (bundled.length > 0 || before.length > 0) print(contextLine(bundled));
  return { head, files: bundled, problems };
};

/** Why a referenced path is not bundled for context, for people. */
const problemText = (
  path: string,
  problem: ContextProblem,
  head: string,
): string => {
  const at = head.slice(0, 7);
  if (problem === 'missing')
    return `${path} is not in the repository at ${at}; a file the plan will create has no lines yet: describe it in words or in the OpenSpec change`;
  if (problem === 'binary')
    return `${path} is binary at ${at}: only text files are bundled for context`;
  return `${path} is over ${LIMITS.fileBytes / 1024 / 1024} MiB at ${at}: too large to bundle for context`;
};

/**
 * The findings with the reason of every unresolved `code:` reference to a path that could not be bundled for
 * context replaced by what went wrong (not in the repository, binary, too large).
 */
export const explainContext = (
  findings: readonly Finding[],
  sync: ContextSync,
): readonly Finding[] =>
  sync.problems.size === 0
    ? findings
    : findings.map((finding) => {
        const ref = finding.details?.['ref'];
        if (finding.code !== 'unresolved-reference' || typeof ref !== 'string')
          return finding;
        const parsed = parseReference(ref);
        if (!parsed.ok || parsed.value.kind !== 'code') return finding;
        const problem = sync.problems.get(parsed.value.path);
        return problem === undefined
          ? finding
          : {
              ...finding,
              message: `${ref}: ${problemText(parsed.value.path, problem, sync.head)}`,
            };
      });
