import { textOf, type BundleFiles } from '../files.js';
import { CONTEXT_FOLDER, contentPath } from '../index/resolve.js';
import type { Limits } from '../limits.js';
import { applyHunks } from '../patch/apply.js';
import type { Patch, PatchFile } from '../patch/parse.js';
import type { BundleFile, BundleJson } from '../schema/bundle.js';
import type { Finding } from '../schema/finding.js';
import { error, warning } from './finding.js';

const mismatch = (path: string, message: string): Finding =>
  error('files-mismatch', `${path}: ${message}`, {
    file: 'bundle.json',
    details: { path },
  });

const firstDifference = (a: string, b: string): number => {
  const left = a.split('\n');
  const right = b.split('\n');
  const at = left.findIndex((line, i) => line !== right[i]);
  return (at === -1 ? left.length : at) + 1;
};

/** Compares one entry of `bundle.json` with its file in the patch. */
const checkListing = (
  file: PatchFile,
  entry: BundleFile,
): readonly Finding[] => {
  const findings: Finding[] = [];
  if (entry.oldPath !== file.oldPath)
    findings.push(
      mismatch(
        file.path,
        `oldPath is ${entry.oldPath ?? 'unset'}, the patch says ${file.oldPath ?? 'unset'}`,
      ),
    );
  if (entry.change !== file.change)
    findings.push(
      mismatch(
        file.path,
        `change is ${entry.change}, the patch says ${file.change}`,
      ),
    );
  if (entry.binary !== file.binary)
    findings.push(
      mismatch(
        file.path,
        `binary is ${entry.binary}, the patch says ${file.binary}`,
      ),
    );
  if (
    !file.binary &&
    (entry.additions !== file.additions || entry.deletions !== file.deletions)
  )
    findings.push(
      mismatch(
        file.path,
        `+${entry.additions ?? '?'} −${entry.deletions ?? '?'} listed, the patch has +${file.additions} −${file.deletions}`,
      ),
    );
  return findings;
};

/** Compares an entry's `before`, `after` and `omitted` with the files present and its kind of change. */
const checkPresence = (
  file: PatchFile,
  entry: BundleFile,
  files: BundleFiles,
): readonly Finding[] => {
  const findings: Finding[] = [];
  const hasBefore = files.has(contentPath(file, 'old'));
  const hasAfter = files.has(contentPath(file, 'new'));
  if (entry.before !== hasBefore)
    findings.push(
      mismatch(
        file.path,
        `before is ${entry.before}, but ${contentPath(file, 'old')} is ${hasBefore ? '' : 'not '}in the bundle`,
      ),
    );
  if (entry.after !== hasAfter)
    findings.push(
      mismatch(
        file.path,
        `after is ${entry.after}, but ${contentPath(file, 'new')} is ${hasAfter ? '' : 'not '}in the bundle`,
      ),
    );
  const expectBefore = entry.omitted === undefined && file.change !== 'added';
  const expectAfter = entry.omitted === undefined && file.change !== 'deleted';
  if (file.binary && entry.omitted !== 'binary')
    findings.push(
      mismatch(file.path, 'a binary file is left out as omitted "binary"'),
    );
  else if (entry.before !== expectBefore || entry.after !== expectAfter)
    findings.push(
      mismatch(
        file.path,
        `a ${file.change} file has before ${expectBefore} and after ${expectAfter}`,
      ),
    );
  if (entry.omitted === 'too-large')
    findings.push(
      warning(
        'file-omitted',
        `${file.path} is left out as too large; the web shows only its diff`,
        { file: 'bundle.json', details: { path: file.path } },
      ),
    );
  return findings;
};

/** Applies a text file's hunks to its before-content and compares with its after-content. */
const checkApply = (
  file: PatchFile,
  files: BundleFiles,
): Finding | undefined => {
  const before = files.get(contentPath(file, 'old'));
  const after = files.get(contentPath(file, 'new'));
  if (
    (file.change !== 'added' && before === undefined) ||
    (file.change !== 'deleted' && after === undefined)
  )
    return undefined;
  const beforeText = before === undefined ? '' : textOf(before);
  const afterText = after === undefined ? '' : textOf(after);
  const applied = applyHunks(beforeText, file);
  if (!applied.ok)
    return error(
      'patch-mismatch',
      `${file.path}: ${applied.error.message} of ${contentPath(file, 'old')}`,
      {
        file: contentPath(file, 'old'),
        line: applied.error.line,
        details: { path: file.path },
      },
    );
  if (applied.value !== afterText) {
    const line = firstDifference(applied.value, afterText);
    return error(
      'patch-mismatch',
      `${file.path}: the after-content differs from the patch at line ${line}`,
      { file: contentPath(file, 'new'), line, details: { path: file.path } },
    );
  }
  return undefined;
};

/** Checks the file list of `bundle.json` against the patch, and the patch against the files (bundle-format). */
export const checkFiles = (
  bundle: BundleJson,
  patch: Patch,
  files: BundleFiles,
  limits: Limits,
): readonly Finding[] => {
  const findings: Finding[] = patch.problems.map((problem) =>
    error('patch-parse', problem.message, {
      file: 'changes.patch',
      line: problem.line,
    }),
  );
  if (patch.files.length > limits.touchedFiles)
    findings.push(
      error(
        'too-many-files',
        `the patch touches ${patch.files.length} files, over the limit of ${limits.touchedFiles}`,
        { file: 'changes.patch' },
      ),
    );
  const expected = new Set<string>();
  for (const file of patch.files) {
    const entry = bundle.files.find((e) => e.path === file.path);
    if (entry === undefined) {
      findings.push(mismatch(file.path, 'in the patch but not in files'));
      continue;
    }
    findings.push(
      ...checkListing(file, entry),
      ...checkPresence(file, entry, files),
    );
    if (entry.before) expected.add(contentPath(file, 'old'));
    if (entry.after) expected.add(contentPath(file, 'new'));
    if (!file.binary && entry.omitted === undefined) {
      const applied = checkApply(file, files);
      if (applied !== undefined) findings.push(applied);
    }
  }
  for (const entry of bundle.files)
    if (!patch.files.some((file) => file.path === entry.path))
      findings.push(
        mismatch(entry.path, 'listed in files but not in the patch'),
      );
  for (const path of files.keys())
    if (
      path.startsWith('files/') &&
      !expected.has(path) &&
      (bundle.format === 1 || !path.startsWith(CONTEXT_FOLDER))
    )
      findings.push(
        error(
          'unexpected-file',
          path.startsWith(CONTEXT_FOLDER)
            ? `${path}: a bundle of format 1 holds no context files`
            : `${path} belongs to no touched file`,
          { file: path },
        ),
      );
  if (bundle.format !== 1) findings.push(...checkContext(patch, files, limits));
  return findings;
};

/** Checks the context files (add-plan-phase D4): none of a touched path, and not too many. */
const checkContext = (
  patch: Patch,
  files: BundleFiles,
  limits: Limits,
): readonly Finding[] => {
  const touched = new Set(
    patch.files.flatMap((file) =>
      file.oldPath === undefined ? [file.path] : [file.path, file.oldPath],
    ),
  );
  const context = [...files.keys()].filter((path) =>
    path.startsWith(CONTEXT_FOLDER),
  );
  const findings: Finding[] = context.flatMap((path) => {
    const repoPath = path.slice(CONTEXT_FOLDER.length);
    return touched.has(repoPath)
      ? [
          error(
            'context-touched',
            `${path}: the patch touches ${repoPath}, so the bundle holds it under files/before/ and files/after/; remove the context copy`,
            { file: path, details: { path: repoPath } },
          ),
        ]
      : [];
  });
  if (context.length > limits.contextFiles)
    findings.push(
      error(
        'too-many-files',
        `the bundle holds ${context.length} context files, over the limit of ${limits.contextFiles}`,
        { details: { limit: limits.contextFiles } },
      ),
    );
  return findings;
};
