import { locateReference } from '../index/resolve.js';
import type { VersionIndex } from '../index/types.js';
import type { Limits } from '../limits.js';
import type { OptionIssue } from '../markdown/items.js';
import type { MarkdownLink } from '../markdown/lex.js';
import { classifyLink, parseReference } from '../references/parse.js';
import { phaseOf } from '../schema/bundle.js';
import type { Finding } from '../schema/finding.js';
import type { Block, Step, Walkthrough } from '../walkthrough/parse.js';
import { INTRO_STEP } from '../walkthrough/parse.js';
import { error, warning } from './finding.js';

const WALK = 'walkthrough.md';
/** Words a step may have before the checks ask to split it. */
export const STEP_WORDS = 400;

/** Checks one link or image: only references and `https`, `http`, `mailto`; images only as `asset:`. */
const checkLink = (link: MarkdownLink, file: string): Finding | undefined => {
  const kind = classifyLink(link.destination);
  const where = {
    file,
    line: link.line,
    details: { destination: link.destination },
  };
  if (kind === 'unsafe')
    return error(
      'unsafe-link',
      `the link ${JSON.stringify(link.destination)} is neither a reference nor https, http or mailto`,
      where,
    );
  if (link.image && kind === 'external')
    return error(
      'external-image',
      `the image ${link.destination} comes from outside the bundle: add it under assets/`,
      where,
    );
  if (link.image && !link.destination.startsWith('asset:'))
    return error(
      'image-not-asset',
      `an image is an asset: reference, not ${link.destination}`,
      where,
    );
  return undefined;
};

/** A rename for a node id Mermaid takes for a keyword: `graph` → `graphNode`, `end-x` → `end_x`. */
const suggestId = (id: string, keyword: string): string =>
  id === keyword ? `${keyword}Node` : id.replace(/[-.]/g, '_');

const checkDiagram = (
  block: Block,
  step: Step,
  limits: Limits,
): readonly Finding[] => {
  const diagram = block.diagram;
  if (diagram === undefined) return [];
  const at = (offset: number): number => block.line + 1 + offset;
  const findings: Finding[] = [];
  if (diagram.chars > limits.diagramChars)
    findings.push(
      error(
        'too-large',
        `the diagram has ${diagram.chars} characters, over the limit of ${limits.diagramChars}`,
        {
          file: WALK,
          line: block.line,
          details: { limit: limits.diagramChars },
        },
      ),
    );
  for (const offset of diagram.callbacks)
    findings.push(
      error(
        'diagram-callback',
        'a click line names a callback; link a reference instead: click <id> "<ref>"',
        { file: WALK, line: at(offset) },
      ),
    );
  for (const offset of diagram.badClicks)
    findings.push(
      error(
        'diagram-click',
        'a click line the format cannot read: click <id> "<ref>" ["tooltip"]',
        { file: WALK, line: at(offset) },
      ),
    );
  for (const reserved of diagram.reservedIds)
    findings.push(
      error(
        'mermaid-reserved-id',
        `the node ${reserved.id} in the ${diagram.type} (block ${block.n} of step ${step.slug}) is read by Mermaid as the keyword ${reserved.keyword}, so the diagram does not render; rename the id (e.g. ${suggestId(reserved.id, reserved.keyword)})`,
        {
          file: WALK,
          line: at(reserved.offset),
          details: {
            node: reserved.id,
            keyword: reserved.keyword,
            place: `walk:${step.slug}/${block.n}`,
          },
        },
      ),
    );
  for (const offset of diagram.directives)
    findings.push(
      warning('mermaid-directive', 'the web drops %%{ … }%% directives', {
        file: WALK,
        line: at(offset),
      }),
    );
  for (const click of diagram.clicks) {
    if (!diagram.linkable)
      findings.push(
        warning(
          'click-not-linkable',
          `${diagram.type} diagrams cannot link nodes; use a flowchart, class or state diagram`,
          { file: WALK, line: at(click.offset) },
        ),
      );
    if (!diagram.nodes.some((node) => node.id === click.node))
      findings.push(
        error('unknown-node', `the diagram has no node ${click.node}`, {
          file: WALK,
          line: at(click.offset),
        }),
      );
    if (classifyLink(click.ref) === 'unsafe')
      findings.push(
        error(
          'unsafe-link',
          `the click target ${JSON.stringify(click.ref)} is neither a reference nor https, http or mailto`,
          { file: WALK, line: at(click.offset) },
        ),
      );
  }
  return findings;
};

const stepHasReference = (step: Step, index: VersionIndex): boolean =>
  step.blocks.some((block) => block.kind === 'diagram') ||
  index.refs.some(
    (use) =>
      use.file === WALK &&
      (use.place === `walk:${step.slug}` ||
        use.place.startsWith(`walk:${step.slug}/`)),
  );

const INTERFACE_FILE =
  /\.(?:css|scss|sass|less|html|vue|svelte|astro|tsx|jsx|component\.ts|xaml|xib|storyboard)$/i;
const INTERFACE_TEST = /\.(?:spec|test)\.[jt]sx$/i;

/** Whether a path looks like a part of a user interface (a stylesheet, a template, a component), by its name. */
const isInterfaceFile = (path: string): boolean =>
  INTERFACE_FILE.test(path) && !INTERFACE_TEST.test(path);

/**
 * Warns when a change looks visual and its story shows no picture: a build that touches interface files, or a plan
 * that points at some as the code it will change.
 */
const checkPictures = (
  walkthrough: Walkthrough,
  index: VersionIndex,
): readonly Finding[] => {
  if (walkthrough.links.some((link) => link.destination.startsWith('asset:')))
    return [];
  const plan = index.bundle !== undefined && phaseOf(index.bundle) === 'plan';
  const paths = [
    ...index.files.map((file) => file.path),
    ...(plan ? index.context : []),
  ].filter(isInterfaceFile);
  const [first] = paths;
  if (first === undefined) return [];
  const which =
    paths.length === 1 ? first : `${first} and ${paths.length - 1} more`;
  return [
    warning(
      'no-picture',
      `the change looks visual (${which}) and the walkthrough shows no picture: add ${plan ? 'mockups of the planned design' : 'screenshots of the result'} under assets/`,
      { file: WALK, details: { paths } },
    ),
  ];
};

/** Checks the walkthrough's shape, its blocks and diagrams, and the story warnings (bundle-checks). */
export const checkWalkthrough = (
  walkthrough: Walkthrough,
  index: VersionIndex,
  limits: Limits,
): readonly Finding[] => {
  const findings: Finding[] = [];
  if (walkthrough.title === undefined)
    findings.push(
      error(
        'walkthrough-title',
        'the walkthrough starts with its one # heading, the title',
        { file: WALK, line: 1 },
      ),
    );
  for (const line of walkthrough.extraTitles)
    findings.push(
      error(
        'walkthrough-title',
        'only the title is a # heading; steps are ## headings',
        { file: WALK, line },
      ),
    );
  const steps = walkthrough.steps.filter((step) => step.slug !== INTRO_STEP);
  if (steps.length === 0)
    findings.push(
      warning('no-steps', 'the walkthrough has no ## step', { file: WALK }),
    );
  for (const step of walkthrough.steps) {
    if (step.words > STEP_WORDS)
      findings.push(
        warning(
          'step-too-long',
          `step ${step.slug} has ${step.words} words; split it`,
          { file: WALK, line: step.line },
        ),
      );
    if (step.slug !== INTRO_STEP && !stepHasReference(step, index))
      findings.push(
        warning(
          'step-without-reference',
          `step ${step.slug} has no reference and no diagram`,
          { file: WALK, line: step.line },
        ),
      );
    for (const block of step.blocks) {
      if (block.html)
        findings.push(
          warning('raw-html', 'raw HTML is shown as text', {
            file: WALK,
            line: block.line,
          }),
        );
      findings.push(...checkDiagram(block, step, limits));
    }
  }
  if (
    !walkthrough.steps.some((step) =>
      step.blocks.some((block) => block.kind === 'diagram'),
    )
  )
    findings.push(
      warning('no-diagram', 'the walkthrough has no diagram', { file: WALK }),
    );
  findings.push(...checkPictures(walkthrough, index));
  for (const link of walkthrough.links) {
    const found = checkLink(link, WALK);
    if (found !== undefined) findings.push(found);
  }
  return findings;
};

/** Checks the links of the OpenSpec documents. */
export const checkOpenSpecLinks = (index: VersionIndex): readonly Finding[] => {
  const links = [
    ...(index.openspec?.documents ?? []).flatMap((d) => d.links),
    ...(index.openspec?.specs ?? []).flatMap((s) => s.links),
  ];
  return links.flatMap((link) => {
    const found = checkLink(link, link.file);
    return found === undefined ? [] : [found];
  });
};

/** Checks every reference made: it parses and resolves; and their number. */
export const checkReferences = (
  index: VersionIndex,
  limits: Limits,
): readonly Finding[] => {
  const findings: Finding[] = index.refs.flatMap((use) => {
    if (use.target !== undefined) return [];
    const parsed = parseReference(use.ref);
    const where = {
      file: use.file,
      line: use.line,
      details: {
        ref: use.ref,
        ...(use.suggestions === undefined
          ? {}
          : { suggestions: use.suggestions }),
      },
    };
    return parsed.ok
      ? [
          error(
            'unresolved-reference',
            `${use.ref}: ${use.reason ?? 'does not resolve'}${use.suggestions === undefined ? '' : ` (closest: ${use.suggestions.join(', ')})`}`,
            where,
          ),
        ]
      : [error('bad-reference', `${use.ref}: ${parsed.error.reason}`, where)];
  });
  if (index.refs.length > limits.references)
    findings.push(
      error(
        'too-many-references',
        `the bundle makes ${index.refs.length} references, over the limit of ${limits.references}`,
      ),
    );
  return findings;
};

/** Warns about touched text files the walkthrough and its diagrams never refer to. */
export const checkCoverage = (index: VersionIndex): readonly Finding[] => {
  const textFiles = index.files
    .filter((file) => !file.binary)
    .map((file) => file.path);
  const walkRefs = index.refs.filter(
    (use) => use.file === WALK && use.target !== undefined,
  );
  const change = index.bundle?.openspec;
  const linksChange =
    change !== undefined &&
    walkRefs.some((use) => /^(openspec|spec):/.test(use.target ?? ''));
  const mentioned = new Set([
    ...(linksChange
      ? textFiles.filter((path) =>
          path.startsWith(`openspec/changes/${change}/`),
        )
      : []),
    ...walkRefs.flatMap((use) => {
      const located =
        use.target === undefined
          ? undefined
          : locateReference(index, use.target);
      const target = located?.ok === true ? located.value : undefined;
      const path =
        target?.path ?? /^(?:patch|code):([^#]+)/.exec(use.target ?? '')?.[1];
      return path === undefined
        ? []
        : [target?.path ?? decodeURIComponent(path)];
    }),
  ]);
  const missing = textFiles.filter((path) => !mentioned.has(path));
  return missing.length === 0
    ? []
    : [
        warning(
          'unreferenced-files',
          `the walkthrough never refers to ${missing.length} of ${textFiles.length} touched files: ${missing.join(', ')}`,
          {
            file: WALK,
            details: {
              paths: missing,
              count: missing.length,
              total: textFiles.length,
            },
          },
        ),
      ];
};

/** Warns about context files no `code:` reference names (add-plan-phase D4); a touched one is `context-touched`. */
export const checkContextUse = (index: VersionIndex): readonly Finding[] => {
  const named = new Set(
    index.refs.flatMap((use) => {
      const parsed = parseReference(use.ref);
      return parsed.ok && parsed.value.kind === 'code'
        ? [parsed.value.path]
        : [];
    }),
  );
  const touched = new Set(
    index.files.flatMap((file) => [file.path, file.oldPath ?? file.path]),
  );
  return index.context
    .filter((path) => !named.has(path) && !touched.has(path))
    .map((path) =>
      warning(
        'unused-context',
        `files/context/${path}: no code: reference names ${path}; remove it`,
        { file: `files/context/${path}`, details: { path } },
      ),
    );
};

/** The extensions of documents a plan may consist of when the project plans without OpenSpec (`docs/plan.md`). */
const PLAN_DOCUMENT = /\.(md|mdx|markdown|txt|rst|adoc)$/i;

/** True for a file a plan may touch: anything under `openspec/`, or a document (Markdown, text, reStructuredText, AsciiDoc). */
export const isPlanDocument = (path: string): boolean =>
  path.startsWith('openspec/') || PLAN_DOCUMENT.test(path);

/** Warns when a plan's patch touches files other than plan documents (add-plan-phase D3). */
export const checkPlan = (index: VersionIndex): readonly Finding[] => {
  if (index.bundle === undefined || phaseOf(index.bundle) !== 'plan') return [];
  const code = index.files
    .map((file) => file.path)
    .filter((path) => !isPlanDocument(path));
  return code.length === 0
    ? []
    : [
        warning(
          'plan-touches-code',
          `the bundle is a plan, but its patch touches ${code.length} file(s) that are not plan documents: ${code.join(', ')}; if this is the build: changebook phase build`,
          { file: 'changes.patch', details: { paths: code } },
        ),
      ];
};

const optionFinding =
  (file: string) =>
  (issue: OptionIssue): Finding =>
    (issue.code === 'option-marked' ? warning : error)(
      issue.code,
      issue.message,
      { file, line: issue.line },
    );

/**
 * Checks the option lists of quick decisions (add-list-items-and-quick-decisions D5) in the walkthrough and every
 * OpenSpec document: `option-marked` is a warning, every other code an error.
 */
export const checkOptionLists = (index: VersionIndex): readonly Finding[] => [
  ...(index.walkthrough?.optionIssues ?? []).map(optionFinding(WALK)),
  ...(index.openspec?.documents ?? []).flatMap((doc) =>
    doc.optionIssues.map(optionFinding(doc.file)),
  ),
  ...(index.openspec?.specs ?? []).flatMap((spec) =>
    spec.optionIssues.map(optionFinding(spec.file)),
  ),
];
