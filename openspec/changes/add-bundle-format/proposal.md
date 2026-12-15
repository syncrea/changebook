# Proposal: the bundle format, its references and the workspace

## Why

Every part of changebook reads or writes the same thing: a **bundle** that describes one change of a product.
The CLI builds and checks it, the server stores and compares its versions and places comments on it, the web
renders it and turns its references into links, the agent skill teaches how to write it. If each part had its own
idea of the layout, of what `patch:src/a.ts#L10-L24` means or of where a comment sits, they would drift apart at
once. This change fixes that contract first, in one browser-safe library, so the CLI, the API and the web can be
built in parallel on top of it.

It also sets up the workspace (Nx, Node 24, the conventions of origami), because nothing else can start without it.

## What Changes

- **The workspace**: an Nx monorepo with npm workspaces, TypeScript, Vitest, ESLint and Prettier as in origami,
  much smaller: one library (`packages/format`), later the CLI and two apps.
- **The bundle format, version 1**: a folder (or a `.tar.gz` of it) with `bundle.json`, `walkthrough.md`,
  `changes.patch`, `files/before/…` and `files/after/…`, an optional `openspec/` (the OpenSpec change) and an
  optional `assets/` (screenshots). Documented precisely, with zod schemas and a worked example bundle that the
  specs of every package use as their fixture.
- **One reference grammar** for links in Markdown and `click` lines in Mermaid: `patch:`, `code:`, `spec:`,
  `openspec:`, `walk:` and `asset:` references, with slug rules for headings, requirements and scenarios.
- **Parsers and an index**: a unified-diff parser, a walkthrough parser (steps, blocks, diagrams and their
  clickable nodes), an OpenSpec parser (requirements, scenarios, headings, tasks). Together they build the
  **bundle index**: every target a reference can name, every reference made, and the back-links between them.
- **Checks**: one function that checks a bundle and answers findings (error or warning, with file and line): the
  layout and schema, the patch against the files, every reference, the walkthrough's shape, sizes, and coverage
  (files the walkthrough never mentions).
- **Comment anchors**: the model of where a comment sits (a target written as a reference, an optional quote of
  selected text, a snapshot of what was there) and the function that places an anchor of one version into the
  next one (same place, moved, changed or outdated).
- **Version comparison**: what changed between two versions of a bundle (files, walkthrough, OpenSpec documents).
- **The API contract**: zod schemas of every body the API takes and answers, shared by the CLI, the API and the web.
- **Archives** (Node only): reading and writing a bundle's `.tar.gz` with our own small tar code and strict limits.

## Capabilities

### New Capabilities

- `bundle-format`: the layout and files of a bundle, `bundle.json`, the walkthrough's structure, archives, limits.
- `bundle-references`: the reference grammar, slugs, what each reference resolves to, back-links.
- `bundle-checks`: what a check finds and how it reports it.
- `comment-anchors`: where a comment sits and how it is placed into a later version.
- `version-comparison`: what changed between two versions of one bundle.

### Modified Capabilities

None (first change).

## Impact

- New: the workspace files (`package.json`, `nx.json`, `tsconfig*.json`, `eslint.config.mjs`, `.prettierrc`),
  `packages/format`, `examples/hello-bundle/` (the worked example as files).
- Dependencies (to approve): `zod`, `marked` (Markdown lexer, also used by the web), `diff` (jsdiff, line diffs for
  version comparison); dev: `nx`, `@nx/js`, `@nx/vitest`, `typescript`, `vitest`, `eslint`, `typescript-eslint`,
  `prettier`. All pure JavaScript, pinned to the versions origami uses where it uses them.
- Every later change (`add-cli`, `add-api`, `add-web`, `add-agent-skill`, `add-deployment`) builds on this one.
