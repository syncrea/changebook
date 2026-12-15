# Tasks

Builds on the open changes as built (`add-bundle-format`, `add-api`, `add-web`, `add-cli`, `add-agent-skill`,
`add-list-items-and-quick-decisions`). It is archived after them: its MODIFIED deltas need their specs in
`openspec/specs/`. The work lands on `main` (decided by the owner); each package is built in its own worktree and
merged back by the orchestrator.

**Decided**: the owner settled every open question of the plan as recommended (the design's "Decided with the
owner"): Mermaid's parser in a second CLI file (2.6–2.7), an explicit `phase build` (2.2), `init` defaults to `build`
(2.1), one finishing holder for the build (package 5), format 2 (1.1).

**Order and dependencies.**

| Package        | Depends on    | Files it touches                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 format       | —             | `packages/format/src/schema/bundle.ts`, `limits.ts`, `checks/{layout,files,content,check}.ts`, `checks/diagrams.ts` (new), `index/{build,resolve,types}.ts`, `anchors/anchor.ts`, `contract/{bundles,common}.ts`, `testing/*`, `index.ts`, `README.md`, their specs; specs elsewhere that assert `format: 1` for a new bundle or `INDEX_VERSION`                                                                                 |
| 2 cli          | 1             | `packages/cli/src/commands/{init,check,publish,pull,refs,add-patch}.ts`, `commands/phase.ts` (new), `lib/context-files.ts` (new), `src/mermaid/parse.ts` (new), `program.ts`, `scripts/bundle.mjs`, `src/build.spec.ts`, `package.json`, `README.md`, `plugin/bin/changebook`, `plugin/bin/changebook-mermaid.mjs` (new)                                                                                                         |
| 3 api + web    | 1             | `apps/api/src/app/bundles/views.ts`, `meta/meta.controller.ts`, their specs; `apps/web/src/app/shared/status.ts`, `shared/status-chip.component.ts`, `features/change/{change-header.component,change-view,version-picker.component,change-page.component}.ts`, `shared/comments/review-dialog.component.ts`, `features/changes/*`, `shared/diff/code-pane.component.ts`, `features/code/file-tree*`, `data/mock/*`, their specs |
| 4 skill        | 1 (the names) | `plugin/skills/changebook/SKILL.md`, `references/{walkthrough,feedback,references}.md`                                                                                                                                                                                                                                                                                                                                           |
| 5 example, e2e | 2, 3          | `scripts/make-example.mjs`, `examples/hello-plan/`, `examples/hello-plan-v2/` (new), the format's example spec, `apps/e2e/src/*`                                                                                                                                                                                                                                                                                                 |

Package 1 is the groundwork: built and merged first. Then 2, 3 and 4 run **in parallel**, one implementing subagent
each, in their own worktrees; their files do not overlap. Package 4 needs only the command and check names this plan
fixes, so it may start together with package 1. Package 5 runs after 2 and 3 are merged, and then publishes the build
version of this change's changebook (decided: one finishing holder; packages 1–4 do not publish).

## 1. Format: the contract (groundwork; `packages/format`)

- [x] 1.1 `src/schema/bundle.ts`: `FORMATS = [1, 2]`, `FORMAT = 2`; a format 2 schema with `phase: 'plan' | 'build'`
      (required); `readBundleJson` answers a `phase` for both (format 1: `build`), e.g. through a `phaseOf(bundle)`
      helper. Specs: the `bundle-format` scenarios of "bundle.json is strict and versioned".
- [x] 1.2 `src/limits.ts`: `contextFiles: 200`; `contract/bundles.ts` `limitsSchema` takes it.
- [x] 1.3 `src/checks/layout.ts` (`files/context/.+` is a layout path), `checks/files.ts` (context files: not touched
      → `context-touched`, the count → `too-many-files`, size as for `files/`; no `unexpected-file` for them),
      `checks/content.ts` (`unused-context`, `plan-touches-code`, coverage counts `openspec:`/`spec:` references as
      mentions of `openspec/changes/<change>/…`). Specs: the `bundle-checks` scenarios.
- [x] 1.4 `src/index/types.ts` (`INDEX_VERSION` 3; `BundleIndex.context: readonly string[]`), `index/build.ts`
      (`collectContents` reads `files/context/*`; a `file` target per context file, label "<path> (unchanged)"),
      `index/resolve.ts` (`resolveCode` falls back to the context copy on either side; the reason for a path neither
      touched nor bundled names both; `contextPath(path)` exported). Specs: the `bundle-references` scenarios.
- [x] 1.5 `src/anchors/anchor.ts`: step mapping and the block ladder of D7, context lines in `linesOf`/`followFile`
      (from context to after-content). Specs: the `comment-anchors` scenarios, and that every existing placement spec
      still passes.
- [x] 1.6 `src/checks/diagrams.ts` (new): `checkDiagrams(index, parse)` of D8 (click lines removed, line mapping,
      `mermaid-syntax`), the `DiagramParser` type exported from the root. Specs with a fake parser.
- [x] 1.7 `src/contract/bundles.ts`: `phase` on `bundleSummarySchema` and `versionInfoSchema` (`phaseSchema` in
      `contract/common.ts`). Specs in `contract.spec.ts`.
- [x] 1.8 `src/testing/build-bundle.ts`: a plan bundle with a context file for other packages' specs;
      `README.md`: format 2, `phase`, `files/context/`, the new codes. Fix specs in every package that assert the
      written format or the index version.
- [x] 1.9 `npm run build && npm test && npm run typecheck && npm run lint` green; merged before 2–3 start.

## 2. CLI (`packages/cli`, `plugin/bin`; parallel)

- [x] 2.1 `commands/init.ts`, `program.ts`: `--plan`; `phase` in the record. Spec: "Starting a plan".
- [x] 2.2 `commands/phase.ts` (new), `program.ts`: `changebook phase [plan|build]`. Spec: "From plan to build".
- [x] 2.3 `lib/context-files.ts` (new): sync `files/context/` from the index's unresolved `code:` references at head
      (`git show`, text and size checks, removal of stale copies, one printed line); called by `check`, `publish`,
      `pack`, `add-patch`. Specs with the throwaway repository helper: "A plan links the code it will change", "The
      build touches the file", a path missing at head.
- [x] 2.4 `commands/refs.ts`, `program.ts`: `refs code --file <path> [--match <text>]` for any file at head. Spec:
      "Finding a function in unchanged code".
- [x] 2.5 `commands/publish.ts`: the guard of D9 (`.state.json` version against the server's latest; a never-synced
      folder for an existing id), its message; the hint to `phase build` after an approved plan. Specs with the fake
      server: "A folder behind the server", "A planned hand-over".
- [x] 2.6 `src/mermaid/parse.ts` (new; Mermaid's `parse`, answers `{ ok, message, line }`), `scripts/bundle.mjs` (a
      second, minified output `plugin/bin/changebook-mermaid.mjs` with `dompurify` aliased to a stub; the main bundle
      keeps it external), `package.json` (`mermaid` 12.2.0 in devDependencies, the web's pin), `src/build.spec.ts`
      (both files equal a fresh build; the CLI's Mermaid version equals the web's).
- [x] 2.7 `commands/check.ts`: load the parser on demand, `checkDiagrams`, `mermaid-unchecked` when the file is
      missing. Specs: "A broken diagram", a valid diagram of each recommended type with click lines.
- [x] 2.8 `npx nx build cli`; build, test, typecheck, lint green; `README.md` of the CLI.

## 3. API and web (`apps/api`, `apps/web`; parallel)

- [x] 3.1 `apps/api`: `meta` announces formats `[1, 2]`; `bundles/views.ts` answers `phase` per version and the
      latest's in summaries. Specs: the `api-bundles` scenarios "An approved plan", "The build follows".
- [x] 3.2 `apps/web/src/app/shared/status.ts` and `status-chip.component.ts`: a status label that knows the phase
      ("Plan approved", "Plan · changes requested"); `features/changes/*`: the "Plan" chip in the list.
- [x] 3.3 `features/change/change-header.component.ts`, `change-page.component.ts`: "Plan"/"Change", "Approve plan" /
      "Plan approved"; `change-view.ts` and `version-picker.component.ts`: plan versions tagged.
- [x] 3.4 `shared/comments/review-dialog.component.ts`: the verdict labels and hints of D2 on a plan version. Spec:
      "Approving a plan".
- [x] 3.5 `shared/diff/code-pane.component.ts` (and `file-facts.component.ts`): context files whole, "Unchanged",
      line picks and comments as `code:`; `features/code/file-tree*`: the "Referenced, unchanged" group. Specs:
      "Opening code a plan points at", "Commenting on it".
- [x] 3.6 `data/mock/*`: a plan change and a change with an approved plan; build, test, typecheck, lint green.

## 4. Skill (`plugin/skills/changebook`; parallel)

- [x] 4.1 `SKILL.md`: the description of D10; "The flow" as plan (v1), build (v2…), feedback and merge; the chat rule;
      "Under orchestrate" with the hand-over; "When to publish a new version" and the "in the meantime" rule as D9.
- [x] 4.2 `references/walkthrough.md`: "A plan walkthrough" with its rules and a model (the hello plan of D11); "How
      it will be verified"; keep decision headings from plan to build; Mermaid is now checked by `check`.
- [x] 4.3 `references/references.md`: `code:` for unchanged files (bundled for context), `refs code --file --match`,
      the codes `context-touched`, `unused-context`, `plan-touches-code`, `mermaid-syntax`, `mermaid-unchecked`.
- [x] 4.4 `references/feedback.md`: verdicts on a plan, `phase build` after "Approve plan", the hand-over and the
      publish refusal.
- [x] 4.5 `npm run format`; every command and flag named exists in the CLI's `--help` after package 2 (checked by the
      finishing package).

## 5. Example and end to end (after 2 and 3)

- [x] 5.1 `scripts/make-example.mjs`: the commits `hello`, `plan: add-name`, `greet by name`; writes
      `examples/hello-plan/` (format 2, plan, context file, plan walkthrough with an open question) and
      `examples/hello-plan-v2/` (build, note, same step headings); `examples/hello-bundle{,-v2}` unchanged.
- [x] 5.2 Specs in `packages/format`: both examples check without error; the placements of D11.
- [x] 5.3 `plugin/bin/changebook check` passes in both example folders (a spec or a script step).
- [x] 5.4 `apps/e2e`: a plan v1 with a thread on a plan block and one on `code:`; "Approve plan"; `phase build`,
      v2; both threads placed in v2 (`changed`/`moved`), the header says "Change".
- [x] 5.5 `npx -y @fission-ai/openspec validate --all`, `npm run build`, `npm test`, `npm run typecheck`,
      `npm run lint`, `npm run e2e` green.
- [x] 5.6 Publish the build version of this change's changebook (prepared in `.changebook/add-plan-phase/`; after
      the server that reads format 2 is deployed).
