import {
  filesFromTexts,
  indexBundle,
  type VersionIndex,
} from '@changebook/format';

import examples from '../../data/mock/example-bundles.json';

/** A delta spec with every operation, scenarios with continuation lines, and a link. */
export const RICH_SPEC = `## ADDED Requirements

### Requirement: Greet by name

\`hello --name <name>\` SHALL greet that name; see [D1](openspec:design#d1).

#### Scenario: A name

- **WHEN** \`hello --name Ada\` runs
  in a terminal
- **THEN** it prints \`Hello, Ada\`
- **AND** exits with 0

## MODIFIED Requirements

### Requirement: Greet the world

Without a name it MUST NOT fail.

## REMOVED Requirements

### Requirement: Shout

**Reason**: nobody used it.
`;

/** Tasks with a preamble, a continuation line and an open task. */
export const RICH_TASKS = `# Tasks

Needs the format first.

## 1. The option

- [x] 1.1 \`greet\` takes an optional name.
- [ ] 1.2 \`main\` reads \`--name\` and passes it on,
      also when it comes last.

## 2. Docs

- [ ] 2.1 The README.
`;

/** The example bundle's skeleton index, its OpenSpec files replaced by `texts`. */
export const exampleIndex = (
  texts: Readonly<Record<string, string>> = {},
): VersionIndex =>
  indexBundle(filesFromTexts({ ...examples['hello-bundle'], ...texts })).index;

/** The example with the rich spec and tasks above. */
export const richIndex = (): VersionIndex =>
  exampleIndex({
    'openspec/specs/greeting/spec.md': RICH_SPEC,
    'openspec/tasks.md': RICH_TASKS,
  });
