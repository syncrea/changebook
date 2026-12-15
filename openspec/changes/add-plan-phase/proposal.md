# Proposal: review a change from its plan onwards

## Why

Today a changebook is published when the code is done. The plan before it (the OpenSpec change, the decisions, the
open questions) reaches the owner as a wall of text in chat, or as a bundle that only half works: a plan points
mostly at code that already exists, and `changebook check` refuses `code:` references to files the patch does not
touch; the web calls the plan a "change" and its verdict "approve" means "merge"; the threads the owner leaves on the
plan's walkthrough are lost as soon as the walkthrough is rewritten from "what will happen" to "what happened"; and a
broken Mermaid diagram is found only when the owner opens the page.

The owner wants changebook to be the place where a change is reviewed from its plan onwards: one bundle per change,
its first version the plan, its later versions the build, every thread on the plan still there when the code arrives.

## What Changes

- **Bundle format 2** (D1): `bundle.json` gets a `phase` (`plan` or `build`) per version, and a bundle may hold
  `files/context/<path>`: files the story refers to that the patch does not touch. Readers read formats 1 and 2; a
  format 1 bundle is a `build` without context files.
- **The phase of a change** (D2, D3): `changebook init --plan` starts a plan; `changebook phase build` turns the bundle
  into a build before its next publish. The server shows the phase of the latest version next to the status; the web
  says "Plan" or "Change", and its verdicts read "Approve plan" / "Request changes to the plan" on a plan.
- **`code:` references to unchanged files** (D4–D6): the CLI copies every file a `code:` reference names and the patch
  does not touch into `files/context/` at the bundle's head, on `check` and `publish`; `changebook refs code --file`
  lists the lines of any file at head; the web opens such a file whole, marked "unchanged", and its lines can be
  commented on.
- **Threads carry over from the plan into the build** (D7): walkthrough steps whose heading was reworded are followed
  by similarity, blocks by equal text, then by similar text, then by number; lines of a context file follow the file
  when the build starts to change it. OpenSpec threads and threads on the plan documents' diff already survive and
  keep doing so.
- **One bundle moves between agents** (D9): a folder that is behind the server can no longer publish over a newer
  version; an agent that takes a bundle over pulls it first. A planned hand-over is not a conflict.
- **Mermaid syntax in `check`** (D8): the format checks every diagram with a parser the caller injects; the CLI uses
  Mermaid's own parser (the web's pinned version), loaded only by `check` and `publish`. This reverses the earlier
  decision to check syntax in the web only; approved by the owner in the plan's review.
- **The skill: plan first, by default** (D10): the description fires on a plan, proposal, design or OpenSpec change
  ready for review; "The flow" becomes plan (v1) → build (v2…) → feedback and merge; a model plan walkthrough with its
  rules; the hand-over under `orchestrate`.
- **An example plan bundle** (D11): `examples/hello-plan` (the hello example's plan, v1) and `examples/hello-plan-v2`
  (its build, v2), made by `scripts/make-example.mjs`, passing `changebook check`.

## Capabilities

### New Capabilities

None. Every part extends a capability of the open changes.

### Modified Capabilities

- `bundle-format` (`add-bundle-format`): format 2, `phase`, `files/context/`.
- `bundle-references` (`add-bundle-format`): `code:` resolves to context files.
- `bundle-checks` (`add-bundle-format`): context files, Mermaid syntax, plan warnings, coverage of the plan documents.
- `comment-anchors` (`add-bundle-format`): steps and blocks followed by similarity; context lines followed into the
  build.
- `cli-bundles` (`add-cli`): `init --plan`, `phase`, context files, `refs code --file`, Mermaid in `check`.
- `cli-server` (`add-cli`): `publish` refuses a folder that is behind the server.
- `api-bundles` (`add-api`): the phase of a change and of each version.
- `web-change-view` (`add-web`): "Plan" or "Change"; context files open whole.
- `web-comments` (`add-web`): the verdicts on a plan.
- `agent-skill` (`add-agent-skill`): plan first, the phases, the plan walkthrough, the hand-over.

## Impact

- `packages/format`: `src/schema/bundle.ts`, `src/checks/{layout,files,content}.ts`, a new `src/checks/diagrams.ts`,
  `src/index/{build,resolve,types}.ts` (`INDEX_VERSION` 3), `src/anchors/anchor.ts`, `src/limits.ts`,
  `src/contract/{bundles,common}.ts`, `src/testing/`, `README.md`.
- `packages/cli`: `commands/{init,check,publish,refs,pull}.ts`, a new `commands/phase.ts` and `lib/context-files.ts`,
  a new `src/mermaid/parse.ts` built into a second file `plugin/bin/changebook-mermaid.mjs`, `scripts/bundle.mjs`,
  `program.ts`.
- `apps/api`: `bundles/views.ts` (phase in summaries and versions), `meta` (formats 1 and 2).
- `apps/web`: `shared/status.ts`, `features/change/{change-header,change-view,version-picker}*`,
  `shared/comments/review-dialog.component.ts`, `features/changes/*`, `shared/diff/code-pane.component.ts`,
  `features/code/file-tree*`, `data/mock/*`.
- `plugin/skills/changebook/`: `SKILL.md`, `references/{walkthrough,feedback,references}.md`.
- `examples/hello-plan{,-v2}`, `scripts/make-example.mjs`, `apps/e2e`.
- Dependencies: the CLI bundles `mermaid` (already pinned by the web at 12.2.0) into a second, lazily loaded file of
  about 5.3 MB; no new package in the repository, but a new use of one, approved by the owner.
- Compatibility: a format 2 bundle needs an updated server; the CLI says so before uploading (`meta.formats`).
