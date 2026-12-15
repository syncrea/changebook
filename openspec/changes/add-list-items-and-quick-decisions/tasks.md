# Tasks

Builds on the open changes as built (`add-bundle-format`, `add-api`, `add-web`, `add-cli`, `add-agent-skill`). It is
archived after them: its MODIFIED deltas need their specs in `openspec/specs/`.

**Order.** Group 1 (the format contract) is the groundwork: one agent builds and merges it first, including the
example bundles and every spec in other packages that counts the example's targets, so nothing breaks under the
others. Then groups 2–5 run **in parallel**, one agent each, in their own worktrees; their files do not overlap:

| Part    | Files it touches                                                                                                                                                                                      |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2 api   | `apps/api/src/app/bundles/log.ts`, `bundles/fold.ts` (only if a log shape needs it), `comments/threads.ts`, `comments/comments.service.ts`, `comments/comments.controller.ts`, their specs            |
| 3 cli   | `packages/cli/src/lib/places.ts`, `commands/comments.ts`, `commands/refs.ts`, `program.ts` (the `--items` flag), their specs, `plugin/bin/changebook` (rebuilt)                                       |
| 4 web   | `apps/web/src/app/shared/render-markdown.ts`, `shared/walk/walk-block.component.ts`, `shared/spec/*`, `shared/comments/*`, `data/threads.store.ts`, `data/mock/*`, `features/feedback/*`, their specs |
| 5 skill | `plugin/skills/changebook/SKILL.md`, `references/feedback.md`, `references/walkthrough.md`, `references/references.md`                                                                                |

Group 4 is the largest; if it is split, 4.1–4.3 (items) go first and 4.4–4.7 (decisions) after, since both touch
`render-markdown.ts`. Group 6 (end to end) runs after 2–4 are merged.

## 1. Format: the contract (groundwork; `packages/format`)

- [x] 1.1 `src/references/parse.ts`: the item path of D1 (`~<n>(.<n>)*`, at most 6 levels) on `walk` (after a
      block, not with a node), `spec` (after a requirement or scenario) and `openspec` (after a document, anchor or
      task number); `item?: readonly number[]` on those variants; `formatReference` writes it; errors for an item
      where none can be. Specs: every row of D1's table, round trips, the `bad-reference` reasons.
- [x] 1.2 `src/markdown/items.ts` (new): `listItems(markdown, { tasks })` → the item tree of D2 (path, text, line,
      options) and `optionList(token)` → the options of D4 (id, label, `recommended` for `(*)`) or why not; `src/markdown/lex.ts` `plainText` leaves
      option lists out. A shared fixture in `src/testing/` (exported by `@changebook/format/testing`): Markdown with
      nested lists, a list in a blockquote, an ordered list starting at 3, task rows, option lists (one with a `(*)`), and the numbering
      it must give (the web's spec uses it too). Specs on the fixture.
- [x] 1.3 Parsers: `src/walkthrough/parse.ts` gives a block its `items` and, for an option list at the top level of
      a step, merges it into the block before it (no block of its own); `src/openspec/parse.ts` gives sections (own
      body up to the next heading of any depth), the document's preamble, tasks, requirements (text before the first
      scenario) and scenarios their `items` and `options`. Specs: the `bundle-format` "Options for a quick decision"
      scenarios.
- [x] 1.4 Index: `src/index/types.ts` (`TargetKind` `item`, `Target.options?`, `INDEX_VERSION` 2),
      `src/index/build.ts` (an item target for every item; options on decision targets), `src/index/resolve.ts`
      (resolution and labels of D3; "has N items" reasons). Specs: the `bundle-references` "Every list item is a
      target" scenarios.
- [x] 1.5 Anchors: `src/anchors/anchor.ts`: `anchorSchema` gets `options?` (`optionSchema`: id, label, `recommended?`);
      `snapshotOf` answers the options too; `placeAnchor` places item anchors as D3 (parent first, equal text, word
      similarity ≥ 0.6 with `diffWords`, same path) and caps at `changed` when options differ. Specs: the
      `comment-anchors` scenarios.
- [x] 1.6 Checks: `src/checks/content.ts` with the codes of D5 (`option-recommended` for a second `(*)`, `option-marked`
      only for `(x)`), in `walkthrough.md` and every OpenSpec document.
      Specs: one per code.
- [x] 1.7 Contract: `src/contract/comments.ts`: `choiceSchema` (`{ option }` in, `{ option, label }` out),
      `createCommentBodySchema` with `choice?` and `body` optional only with a choice, `editCommentBodySchema`
      (`{ body?, choice? }`, at least one) replacing `textBodySchema` for `PATCH`, `threadSchema.choice?`; the error
      codes `no-options`, `unknown-option`, `choice-from-agent`, `decision-exists` in `API_ERROR_CODES`
      (`src/contract/common.ts`). Specs: each schema with and without a choice.
- [x] 1.8 Examples: `scripts/make-example.mjs` gives `examples/hello-bundle`'s `design.md` an "Open Questions" section
      with one question and two `( )` options, and `hello-bundle-v2` answers it (the item rewritten as decided);
      regenerate both, then fix every spec in `packages/format`, `packages/cli`, `apps/api` and `apps/web` that
      counts the example's targets or blocks. `packages/format/README.md`: the item path in the grammar table, the
      option syntax, the new check codes.
- [x] 1.9 `npm run build && npm test && npm run typecheck && npm run lint` green; merged before groups 2–5 start.

## 2. API: decisions are stored (`apps/api`; parallel)

- [x] 2.1 `src/app/bundles/log.ts`: the `comment` line gets `choice?: { option, label }`; `comment-edited` gets
      `body?` and `choice?` (at least one). Old logs read unchanged (spec with a log written before).
- [x] 2.2 `src/app/comments/threads.ts`: the fold keeps `choice` and applies edits of it; `threadAnswer` answers it.
- [x] 2.3 `src/app/comments/comments.service.ts`: `create` with a choice (D7: `no-options`, `unknown-option`,
      `choice-from-agent`, the anchor's options and the choice's label from the index, `decision-exists` from the
      caller's drafts and the open decision threads placed on the target in that version); `edit` takes
      `{ body?, choice? }`. `comments.controller.ts` parses `editCommentBodySchema`.
- [x] 2.4 Specs: the `api-comments` scenarios "A decision is a comment with a choice" and "One choice per item";
      placement of an item thread from the example's v1 into v2 (`changed`, options gone).

## 3. CLI: places and decisions (`packages/cli`; parallel)

- [x] 3.1 `src/lib/places.ts`: item places of D10 (`design "Open Questions", item 3`, `walkthrough step "…", list 2,
item 3`, `spec … / Scenario '…', step 2`, `task 2.3, item 1`); `versionsToIndex` also for item targets;
      `formatThread` prints a decision (question, options with `(x)` on the picked one, `(*)` on a recommended one that is not picked, `<- picked
  (recommended)`). Specs in
      `places.spec.ts`.
- [x] 3.2 `src/commands/comments.ts`: `--json` adds `decision` (question, options with `recommended` and `chosen`, chosen, recommended) to each
      thread with a choice. Spec in `api-commands.spec.ts` with the fake server.
- [x] 3.3 `src/commands/refs.ts` and `src/program.ts`: `--items` (items left out without it; decisions marked with
      their options, `(*)` after the recommended one). Spec: the `cli-bundles` scenario.
- [x] 3.4 `npx nx build cli` (the committed `plugin/bin/changebook`); the build spec stays green.

## 4. Web: items and the decision control (`apps/web`; parallel)

- [x] 4.1 `src/app/shared/render-markdown.ts`: option `target` (and `itemOffset`); after sanitizing, number the
      `<li>`s by D2 and set `data-cb-target`/`data-cb-label`; replace option lists by an empty
      `[data-cb-decision]` slot carrying the options. Spec against the format's shared fixture (1.2).
- [x] 4.2 Callers pass their target: `shared/walk/walk-block.component.ts`, `shared/spec/spec-markdown.directive.ts`
      and `doc-section.component.ts` (section reference, offset across the Markdown runs around task rows, nested items
      under task rows), `shared/spec/requirement-card.component.ts` (requirement body; scenario step rows as
      `<scenario>~<n>`), `shared/spec/openspec-view.ts` where it cuts bodies.
- [x] 4.3 Comment mode: `shared/comments/labels.ts` (item labels), `shared/comments/dom.ts` (`pickOfSelection`:
      nearest target holding both ends), `target-picker.ts` and `page-marks.ts`/`pins.ts` if a pin on an `<li>`
      needs a slot. Specs: the `web-comments` scenarios of "What can be commented" and "Selected text becomes a
      quote".
- [x] 4.4 Data: `src/app/data/threads.store.ts` creates a decision (`choice`), changes and withdraws it (`PATCH`,
      `DELETE`), and answers the open decisions of a version (D11) from the index and the placed threads;
      `data/mock/*` learns choices.
- [x] 4.5 `shared/comments/decision-slots.ts` (new) fills every `[data-cb-decision]` slot with the control of D8
      (radio group, open / draft / sent / answered states, the quiet "recommended" mark of D8 in Mist with
      `thumbs-up`, never pencil, "Add a note", keyboard), in the tokens of
      `docs/design/DESIGN.md` (pencil only on the owner's pick).
- [x] 4.6 Threads show their choice: `shared/comments/thread-card.component.ts`, `composer.component.ts` (a decision's
      options, the note), `review-dialog.component.ts` (the pick in the list, "N decisions are still open").
- [x] 4.7 The count: `shared/comments/feedback-bar.component.ts` (bar and banner), `features/feedback/feedback-groups.ts`
      and `feedback-tab.component.ts` ("Open decisions" first). Specs: the `web-comments` scenarios of "Quick
      decisions are picked in place" and "Open decisions are counted".

## 5. Skill (`plugin/`; parallel)

- [x] 5.1 `plugin/skills/changebook/references/walkthrough.md` and `SKILL.md` "Writing the walkthrough": list items
      are places; when and how to declare options (D4, 2–6 clear answers, `\( )` for a literal), when to mark one `(*)` (a
      reason to prefer it, said in the question; at most one), with the example of
      the design's open question.
- [x] 5.2 `references/feedback.md` and `SKILL.md` "Feedback": item places in the list of places; a decision in
      `comments` (text and JSON); the loop of D10 (carry it out, rewrite as decided, drop the options, `address`); the
      row "is a decision" in the answering table.
- [x] 5.3 `references/references.md`: the item path in the schemes, `refs --items`, the new check codes.

## 6. End to end (`apps/e2e`; after 2–4)

- [x] 6.1 `apps/e2e/src/review-round.e2e.ts`: the owner comments on an open-question item and picks an option on
      another, sends the review; the agent's `changebook comments --json` shows the item place and the decision;
      the agent publishes v2 with the question decided and addresses both; the web shows the decision answered in v2.
- [x] 6.2 `npx -y @fission-ai/openspec validate --all`, `npm run build`, `npm test`, `npm run typecheck`,
      `npm run lint`, `npm run e2e` green.
