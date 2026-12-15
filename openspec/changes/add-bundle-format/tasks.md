# Tasks

This change is the groundwork: it is built and merged before `add-cli`, `add-api` and `add-web` start, which then
run in parallel. Group 1 first, then 2–4 in order (each builds on the one before); 5 and 6 can run beside 4.

## 1. Workspace (D1)

- [x] 1.1 Root `package.json` (`type: module`, workspaces `packages/*` and `apps/*`, engines `node >=24`, scripts
      `build`, `test`, `typecheck`, `lint`, `format`), `nx.json` (`@nx/js/typescript`, `@nx/vitest`, caching as in
      origami), `tsconfig.base.json` and `tsconfig.json` (references), `eslint.config.mjs` (origami's TypeScript and
      Angular rules, no project-specific lists), `.prettierrc`, `.prettierignore`. Dev dependencies pinned to
      origami's versions. Verify: `npm install`, `npm run build/test/typecheck/lint` pass on an empty workspace.
- [x] 1.2 `packages/format` copied in shape from origami's `packages/config` (package.json with `main` at
      `src/index.ts` and the `@changebook/source` condition, exports `.` and `./archive`, the three tsconfig files,
      `vitest.config.mts`). A lint rule forbids `node:*` imports outside `src/archive/`.

## 2. Schemas, slugs, references (D4, D7, D8, D11)

- [x] 2.1 `src/schema/bundle.ts`: the zod schema of `bundle.json` format 1 (strict), `readBundleJson` answering a
      `Result`; `src/limits.ts` with the limits of D11. Specs: the scenarios of `bundle-format` on `bundle.json`.
- [x] 2.2 `src/slug.ts`: `slug`, `uniqueSlugs`, the design short anchor. Specs: umlauts, `ß`, duplicates, empty.
- [x] 2.3 `src/references/parse.ts`: the grammar of D7 (`parseReference`, `formatReference`, percent-encoding of
      paths), `isExternalLink`. Specs: every row of the D7 table, round trips, the error reasons.

## 3. Parsers (D5, D6, D9) and the index (D10)

- [x] 3.1 `src/patch/`: the unified-diff parser (headers, renames, copies, modes, binary, C-quoted paths, hunks,
      line numbers, no-newline marker) and `applyHunks(before, file)` → after. Specs on real `git diff` output kept
      as fixtures (made once by a script and committed).
- [x] 3.2 `src/walkthrough/`: title, steps, blocks over `marked`'s lexer; diagrams; `click` lines (both link
      forms, callbacks refused) and the light node-id scan; block text for snapshots.
- [x] 3.3 `src/openspec/`: proposal and design headings, delta specs (ADDED/MODIFIED/REMOVED/RENAMED sections,
      requirements, scenarios), tasks with numbers.
- [x] 3.4 `src/index/`: `indexBundle(files)` → targets (reference, label, text), refs (place, resolution with
      reason), back-links (with containment of line ranges). Specs: the `bundle-references` scenarios on the
      example bundle.

## 4. Checks, anchors, comparison, contract (D12–D15)

- [x] 4.1 `src/checks/`: `checkBundle(files)` → findings (schema in `src/schema/finding.ts`); every code named in
      the `bundle-checks` and `bundle-format` specs, with a spec each.
- [x] 4.2 `src/anchors/`: the anchor schema, `snapshotOf(index, target, quote?)`, `placeAnchor(anchor, from, to)`.
      Specs: the `comment-anchors` scenarios with the example's version 1 and 2 and small variants.
- [x] 4.3 `src/compare/`: `compareVersions(a, b)` with `diff` (jsdiff). Specs: the `version-comparison` scenarios.
- [x] 4.4 `src/contract/`: the zod schemas of the API's bodies and answers, the error shape, the event shapes, as
      listed in `add-api` design D3 (written here, used there). Specs: each schema accepts the examples of
      `add-api` design and refuses an unknown field.

## 5. Archives (D3)

- [x] 5.1 `src/archive/`: `packBundle(files)` (deterministic ustar + gzip) and `readArchive(stream, limits)` (streams
      gunzip with `maxOutputLength`, ustar reading with every refusal of D3). Specs: equal bytes for the same
      content; a symlink, hardlink, device, `..`, absolute path, backslash, duplicate, too many entries, too large
      unpacked, a truncated archive; long paths through the ustar prefix.

## 6. The worked example

- [x] 6.1 `examples/hello-bundle/` and `examples/hello-bundle-v2/` as in the design's worked example, made by a
      script (`scripts/make-example.mjs`) from a throwaway git repository so the patch is real git output;
      `checkBundle` passes on both. A spec keeps them valid.
- [x] 6.2 `packages/format/README.md`: the format for people, linking to the specs (layout, `bundle.json`, the
      grammar table, slug rules, anchors, limits). It is what the agent skill points to.
