import { textOf, type BundleFiles } from '../files.js';
import { indexBundle } from '../index/build.js';
import type { VersionIndex } from '../index/types.js';
import { LIMITS, type Limits } from '../limits.js';
import { parsePatch } from '../patch/parse.js';
import { readBundleJson } from '../schema/bundle.js';
import type { Finding } from '../schema/finding.js';
import {
  checkContextUse,
  checkCoverage,
  checkOpenSpecLinks,
  checkOptionLists,
  checkPlan,
  checkReferences,
  checkWalkthrough,
} from './content.js';
import { checkFiles } from './files.js';
import { error } from './finding.js';
import { checkLayout } from './layout.js';

/** Options of {@link checkBundle}. */
export interface CheckOptions {
  /** The limits to check against; the defaults when not given. */
  readonly limits?: Limits;
  /** The bundle's index (its skeleton), when the caller has it already. */
  readonly index?: VersionIndex;
}

const checkOpenSpecPresence = (
  named: string | undefined,
  files: BundleFiles,
): readonly Finding[] => {
  const present = [...files.keys()].some((path) =>
    path.startsWith('openspec/'),
  );
  if (named !== undefined && !present)
    return [
      error(
        'openspec-missing',
        `bundle.json names the OpenSpec change ${named}, but the bundle has no openspec/`,
        { file: 'bundle.json' },
      ),
    ];
  if (named === undefined && present)
    return [
      error(
        'openspec-unnamed',
        'the bundle holds openspec/ but bundle.json names no OpenSpec change',
        { file: 'bundle.json' },
      ),
    ];
  return [];
};

/**
 * Checks a bundle (bundle-checks): the layout and `bundle.json`, the file list against the patch and the
 * patch against the files, the walkthrough, every reference and link, diagrams, option lists, limits, OpenSpec, and the
 * warnings that help the story, context files and plans (add-plan-phase). A bundle passes when no finding is an
 * error. The CLI and the server use it alike. Mermaid's syntax is checked apart, by `checkDiagrams`.
 */
export const checkBundle = (
  files: BundleFiles,
  options: CheckOptions = {},
): readonly Finding[] => {
  const limits = options.limits ?? LIMITS;
  const findings: Finding[] = [...checkLayout(files, limits)];
  const bundleBytes = files.get('bundle.json');
  const bundle =
    bundleBytes === undefined ? undefined : readBundleJson(textOf(bundleBytes));
  if (bundle !== undefined && !bundle.ok) {
    findings.push(
      error(bundle.error.code, bundle.error.message, {
        file: 'bundle.json',
        details: { fields: bundle.error.fields },
      }),
    );
    if (bundle.error.code === 'unknown-format')
      return [findings.at(-1) as Finding];
  }
  const index = options.index ?? indexBundle(files).index;
  if (bundle?.ok === true) {
    const patchBytes = files.get('changes.patch');
    findings.push(
      ...checkFiles(
        bundle.value,
        parsePatch(patchBytes === undefined ? '' : textOf(patchBytes)),
        files,
        limits,
      ),
    );
    findings.push(...checkOpenSpecPresence(bundle.value.openspec, files));
  }
  if (index.walkthrough !== undefined)
    findings.push(...checkWalkthrough(index.walkthrough, index, limits));
  findings.push(
    ...checkOpenSpecLinks(index),
    ...checkOptionLists(index),
    ...checkReferences(index, limits),
    ...checkContextUse(index),
    ...checkCoverage(index),
    ...checkPlan(index),
  );
  return findings;
};
