import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { filesFromTexts, textOf, type BundleFiles } from '../files.js';

const ROOT = join(import.meta.dirname, '../../../..');

/**
 * The example bundles under `examples/`, for the specs of every package: the hello change of format 1 in two
 * versions, and the same change as a plan and its build (format 2, add-plan-phase D11).
 */
export type ExampleName =
  | 'hello-bundle'
  | 'hello-bundle-v2'
  | 'hello-plan'
  | 'hello-plan-v2';

const readTree = (dir: string): BundleFiles => {
  const files = new Map<string, Uint8Array>();
  for (const entry of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    files.set(
      relative(dir, full).split(sep).join('/'),
      new Uint8Array(readFileSync(full)),
    );
  }
  return files;
};

/** An example bundle as a file map. */
export const loadExample = (name: ExampleName): BundleFiles =>
  readTree(join(ROOT, 'examples', name));

/** The patch parser's fixture: real `git diff` output and the files on both sides. */
export const loadPatchFixture = (): BundleFiles =>
  readTree(join(ROOT, 'packages/format/fixtures/patch'));

/** A copy of a bundle with some files replaced (a string or bytes) or removed (`undefined`). */
export const withFiles = (
  files: BundleFiles,
  changes: Readonly<Record<string, string | Uint8Array | undefined>>,
): BundleFiles => {
  const next = new Map(files);
  for (const [path, content] of Object.entries(changes)) {
    if (content === undefined) next.delete(path);
    else
      next.set(
        path,
        filesFromTexts({ [path]: content }).get(path) as Uint8Array,
      );
  }
  return next;
};

/** A copy of a bundle with `bundle.json` changed by a function. */
export const withBundleJson = (
  files: BundleFiles,
  change: (json: Record<string, unknown>) => Record<string, unknown>,
): BundleFiles =>
  withFiles(files, {
    'bundle.json': JSON.stringify(
      change(
        JSON.parse(textOf(files.get('bundle.json') as Uint8Array)) as Record<
          string,
          unknown
        >,
      ),
    ),
  });

/** A text file of a bundle. */
export const text = (files: BundleFiles, path: string): string =>
  textOf(files.get(path) as Uint8Array);
