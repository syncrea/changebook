import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import {
  checkBundle,
  checkDiagrams,
  indexBundle,
  LIMITS,
  passes,
  textOf,
  type BundleFiles,
  type Finding,
  type Limits,
  type VersionIndex,
} from '@changebook/format';
import { packBundle, readBundleFolder } from '@changebook/format/archive';

import type { BundleFolder } from '../lib/bundle-folder.js';
import { explainContext, syncContext } from '../lib/context-files.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { loadDiagramParser, mermaidFile } from '../lib/mermaid.js';

/** The one-line summary of a check: references, diagrams and the touched files the story mentions. */
export interface CheckSummary {
  readonly references: number;
  readonly diagrams: number;
  readonly filesMentioned: number;
  readonly files: number;
}

/** A finding as one line: `walkthrough.md:14 error unresolved-reference: …`. */
export const findingLine = (finding: Finding): string => {
  const place =
    finding.file === undefined
      ? 'bundle'
      : finding.line === undefined
        ? finding.file
        : `${finding.file}:${finding.line}`;
  return `${place} ${finding.severity} ${finding.code}: ${finding.message}`;
};

/** Counts what the index says about the story's reach. */
export const summarize = (index: VersionIndex): CheckSummary => {
  const targets = new Set(
    index.refs.flatMap((use) => (use.target === undefined ? [] : [use.target])),
  );
  const mentioned = index.files.filter((file) =>
    [...targets].some((target) =>
      [`patch:`, `code:`].some((scheme) => {
        const prefix = `${scheme}${file.path}`;
        return target === prefix || target.startsWith(`${prefix}#`);
      }),
    ),
  );
  return {
    references: index.refs.length,
    diagrams: (index.walkthrough?.steps ?? [])
      .flatMap((step) => step.blocks)
      .filter((block) => block.diagram !== undefined).length,
    filesMentioned: mentioned.length,
    files: index.files.length,
  };
};

/** The summary as one line. */
export const summaryLine = (summary: CheckSummary): string =>
  `${summary.references} references, ${summary.diagrams} diagrams, ${summary.filesMentioned} of ${summary.files} files mentioned`;

/** The warning when Mermaid's parser is missing: the diagrams go unchecked (add-plan-phase D8). */
export const mermaidUnchecked = (diagrams: number, file: string): Finding => ({
  severity: 'warning',
  code: 'mermaid-unchecked',
  message: `${diagrams} diagram${diagrams === 1 ? '' : 's'} not checked: Mermaid's parser (${file}) is missing; open the version in the web once to see them`,
  file: 'walkthrough.md',
});

/**
 * Runs every check on a bundle folder: first brings `files/context/` in line with the references (printing its line
 * with `print`), then the format's checks, then the diagrams with Mermaid's parser, loaded only when there are any.
 */
export const checkFolder = async (
  ctx: Context,
  folder: BundleFolder,
  print: (text: string) => void,
  limits: Limits = LIMITS,
): Promise<{
  readonly files: BundleFiles;
  readonly findings: readonly Finding[];
  readonly summary: CheckSummary;
}> => {
  const sync = await syncContext(ctx, folder, print);
  const files = await readBundleFolder(folder.dir);
  const { index } = indexBundle(files);
  const summary = summarize(index);
  const findings = [
    ...explainContext(checkBundle(files, { limits, index }), sync),
  ];
  if (summary.diagrams > 0) {
    const parse = await loadDiagramParser(ctx);
    findings.push(
      ...(parse === undefined
        ? [mermaidUnchecked(summary.diagrams, mermaidFile(ctx))]
        : await checkDiagrams(index, parse)),
    );
  }
  return { files, findings, summary };
};

/** Prints findings, errors first. */
export const printFindings = (
  print: (text: string) => void,
  findings: readonly Finding[],
): void => {
  for (const finding of [...findings].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1,
  ))
    print(findingLine(finding));
};

/** `changebook check [--json]` (D7): the findings with their places and a summary; exit 1 on any error. */
export const check = async (
  ctx: Context,
  folder: BundleFolder,
  options: { readonly json?: boolean },
): Promise<number> => {
  const { findings, summary } = await checkFolder(
    ctx,
    folder,
    options.json === true ? ctx.err : ctx.out,
  );
  const ok = passes(findings);
  if (options.json === true)
    ctx.out(JSON.stringify({ passes: ok, findings, summary }, null, 2));
  else {
    printFindings(ctx.out, findings);
    ctx.out(summaryLine(summary));
  }
  return ok ? EXIT.ok : EXIT.refused;
};

/** The warnings only the CLI finds: the server does not repeat them after a publish. */
const LOCAL_WARNINGS = new Set(['mermaid-unchecked']);

/**
 * Checks a bundle folder ({@link checkFolder}) and refuses it (exit 1, findings on stderr) when it has errors.
 * Warnings go to stderr too; with `printWarnings` false only those the server does not report again (publish
 * prints the server's).
 */
export const checkedFiles = async (
  ctx: Context,
  folder: BundleFolder,
  options: {
    readonly limits?: Limits;
    readonly printWarnings?: boolean;
    readonly print?: (text: string) => void;
  } = {},
): Promise<BundleFiles> => {
  const { files, findings } = await checkFolder(
    ctx,
    folder,
    options.print ?? ctx.err,
    options.limits,
  );
  if (!passes(findings)) {
    printFindings(ctx.err, findings);
    fail(
      EXIT.refused,
      `${folder.id} has errors: fix them first (\`changebook check\`)`,
    );
  }
  for (const finding of findings)
    if (options.printWarnings !== false || LOCAL_WARNINGS.has(finding.code))
      ctx.err(findingLine(finding));
  return files;
};

/** `changebook pack [--out <file>]` (D7): checks, then writes the format's deterministic archive. */
export const pack = async (
  ctx: Context,
  folder: BundleFolder,
  options: { readonly out?: string },
): Promise<void> => {
  const files = await checkedFiles(ctx, folder);
  const json = JSON.parse(textOf(files.get('bundle.json') as Uint8Array)) as {
    version: number;
  };
  const archive = packBundle(files);
  if (!archive.ok) return fail(EXIT.refused, archive.error);
  const out = resolve(
    ctx.cwd,
    options.out ?? `${folder.id}-v${json.version}.tar.gz`,
  );
  await writeFile(out, archive.value);
  ctx.out(out);
};
