# Tasks

Builds on the open changes as built. It is archived after them: its MODIFIED deltas need their specs in
`openspec/specs/`.

**Order.** Group 1 (the format) is the groundwork: one agent builds and merges it first, with the bumped index and every
spec in other packages it touches, so all is green. Then groups 2 to 5 run **in parallel**, one agent each, in their own
worktrees; their files do not overlap. Group 6 checks it all together.

| Group          | Files it owns                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 format       | everything in `packages/format`; the one line of 1.8 in `render-markdown.ts`; specs elsewhere only where the new index breaks them                                                                                                                      |
| 2 web rows     | `apps/web/src/app/shared/render-markdown.ts`, `shared/spec/*`, `shared/walk/walk-block.component.ts`, `shared/comments/labels.ts`, their specs                                                                                                          |
| 3 web diagrams | `apps/web/src/app/shared/walk/mermaid.ts`, `walk-diagram.component.ts`, `shared/figure/figure-viewer.component.ts`, `shared/comments/{pins,page-marks,dom,comment-layer.component}.ts`, `apps/web/src/styles.css`, `docs/design/DESIGN.md`, their specs |
| 4 cli and api  | `packages/cli/src/lib/places.ts`, `commands/refs.ts`, their specs, `plugin/bin/changebook` (rebuilt); `apps/api/src/app/{bundles,comments}/*.spec.ts`                                                                                                   |
| 5 skill        | `plugin/skills/changebook/SKILL.md`, `references/{references,walkthrough,feedback}.md`                                                                                                                                                                  |
| 6 check        | `apps/e2e/src/*`, `.nx/version-plans/`, fixes                                                                                                                                                                                                           |

Neighbour: the branch `changed-steps` touches `walk-view.ts`, `walkthrough-tab.component.ts`, `packages/format/src/index.ts`
and `DESIGN.md`. Nothing here depends on it. No new dependency.

The answers to the open questions change 1.5 and 3.3 (the other kinds of boxes) and, if frames come along, 1.1, 1.4 and 3.2.

## 1. Format: the contract (groundwork; `packages/format`)

- [ ] 1.1 `src/references/parse.ts`: `part?: { kind, n }` with `~r`, `~m`, `~n` (D1) where the grammar allows it; box ids
      percent-encoded (D6); `formatReference` writes both; the reasons of `bad-reference`. Verify: every row of D1's
      table and the scenarios of "One grammar for references", round trips, and `patch:notes~r3` stays a path.
- [ ] 1.2 `src/markdown/rows.ts` (new): `tableRows(markdown)` → `{ n, name, text, line }` (D2), tables in quotes and list
      items included. `src/testing/rows-fixture.ts` (exported like `testing/items`): two tables around a list, a table in a
      quote and one in a list item, an empty first cell, a table with a header only. Verify: specs on the fixture; the
      `ITEM_FIXTURE` specs pass unchanged.
- [ ] 1.3 `src/walkthrough/parse.ts` and `src/openspec/parse.ts` give `rows` to blocks, documents, sections, tasks,
      requirements and scenarios (own text only; rows under a task are the task's). Verify: specs for each.
- [ ] 1.4 `src/walkthrough/sequence.ts` (new): the reader of D4 (`participants`, `messages`, `notes`).
      `src/testing/diagram-fixture.ts` (exported): the nine sources of D4 with their participants, names, messages and
      notes. Verify: specs on the fixture, one test per rule of D4's list.
- [ ] 1.5 `src/walkthrough/boxes.ts` (new): the readers of ER, C4, architecture, requirement, kanban and block diagrams, one
      small function each; sources for each in the fixture. `src/walkthrough/mermaid.ts`: `COMMENTABLE_DIAGRAMS`,
      `Diagram.commentable`, `messages`, `notes`; the reader chosen by kind; flowchart, class, state and all other kinds
      as today. Verify: the existing specs of `mermaid.ts` pass unchanged; a sequence diagram has no node `every`.
- [ ] 1.6 Index: `src/index/types.ts` (kinds `row`, `message`, `note`; `INDEX_VERSION` 5), `build.ts`, `resolve.ts` (labels of
      D11, "has 4 rows", "has 7 messages"). Verify: the scenarios of "Every table row is a target" and "The parts of a
      diagram are targets"; a click line in a sequence diagram still warns.
- [ ] 1.7 `src/anchors/follow.ts` (new): `follow(old, at, new, how)` with the rules of D7, over `diffArrays`. `src/anchors/anchor.ts`:
      rows, messages and notes placed by it after their parent; participants paired as in D8; `placeNode` prefers the
      continuing block and falls back to the name. `placeItem` stays untouched. Verify: one spec per row of both tables of D7,
      the scenarios of `comment-anchors`, and every existing anchor spec unchanged.
- [ ] 1.8 `README.md` (the grammar, rows, diagram parts, what is commentable), `package.json` exports of the two fixtures. In
      `apps/web/src/app/shared/render-markdown.ts` one line: `sanitizeSvg` keeps `data-et`, `data-id`, `data-from` and
      `data-to` (D5), so that groups 2 and 3 do not share the file.
      `npm run build && npm test && npm run typecheck && npm run lint` green; merged before groups 2 to 5 start.

## 2. Web: table rows (`apps/web`; parallel)

- [ ] 2.1 `shared/render-markdown.ts`: number the `<tr>`s of every `<tbody>` (`~r<n>`), option `rowOffset`. Verify: the spec
      against `rows-fixture`; list items keep their numbers.
- [ ] 2.2 `shared/spec/doc-section.component.ts` and `requirement-card.component.ts` pass `rowOffset` (Markdown around task rows;
      a scenario's text after its steps, counted from the format's rows of the scenario). `walk-block.component.ts` needs its
      target only. Verify: specs with a table before and after a task, and one in a scenario.
- [ ] 2.3 `shared/comments/labels.ts`: rows, messages, notes, participants and entities (D11), the first cell cut at 28
      characters. Verify: `comments.spec.ts` for each word, also without an index.

## 3. Web: the parts of diagrams, pins and the look (`apps/web`; parallel)

- [ ] 3.1 `shared/walk/mermaid.ts`: `finishDiagram` reads `data-et`, `data-id`, `data-from` and `data-to` (kept since 1.8) and then removes them. Participants, with the bottom box as `data-cb-twin`. Verify: a spec that
      renders the fixture with the pinned Mermaid and finds every participant once at the top; a source with
      `data-cb-target` in its words marks nothing.
- [ ] 3.2 Messages and notes: grouped, with their area, only when all agree (D5). A line break between the `<text>`s of one
      message, so a quote across them is found. Verify: the fixture with real Mermaid; a changed SVG with one arrow less
      marks none.
- [ ] 3.3 Entities and the other kinds of boxes by their id (D5). Verify: the fixture with real Mermaid, per kind.
- [ ] 3.4 `shared/comments/pins.ts`, `page-marks.ts`, `dom.ts`, `comment-layer.component.ts`: a pin of a `<tr>` at the height of its
      row, on phones on its right end; no pin and no Tab stop on a twin, and jumping to a thread goes to the top box; the
      sideways scroll of a diagram counts for its pins. Verify: `comment-layer.spec.ts` and `dom.spec.ts`.
- [ ] 3.5 `styles.css`: the rectangle and tint of messages and notes instead of the glow; focus by keyboard looks the same;
      `walk-diagram.component.ts` sets the smallest width of a sequence diagram on phones (three quarters of its
      `viewBox`). `figure-viewer.component.ts` removes the new marks. Verify: by eye against the mockups of the plan, light
      page and pane; the viewer has no target.
- [ ] 3.6 `docs/design/DESIGN.md`: rows and diagram parts under "Threads and Pins" and "Comment Mode"; the phone rule under
      "Figures".

## 4. CLI and API (parallel)

- [ ] 4.1 `packages/cli/src/lib/places.ts`: the places of D11. Verify: `places.spec.ts` for a row, a message with and without
      words, a note, a participant and an entity, `moved from` and `outdated`.
- [ ] 4.2 `packages/cli/src/commands/refs.ts`: rows, messages and notes only with `--items`; the help text of the flag. Verify:
      the scenario "Rows and messages".
- [ ] 4.3 `npx nx build cli` (the committed `plugin/bin/changebook`).
- [ ] 4.4 `apps/api`, specs only: a stored index of version 4 is rebuilt; a comment on `~r3`, `~m4` and an encoded entity is
      stored with the right snapshot; it is placed over three versions; an old log with comments on items and boxes gives
      the same places as before.

## 5. Skill (`plugin/skills/changebook`; parallel)

- [ ] 5.1 `references/walkthrough.md`: the diagram table gets "Can be commented on"; rows are places (one point per row, a
      first cell that names it). `references/references.md`: the new forms, `refs --items`. `references/feedback.md`: how the places
      read. `SKILL.md`: one line where list items are named. Verify: every example resolves with the built CLI.

## 6. The check together (after 2 to 5)

- [ ] 6.1 `apps/e2e/src/rows-and-parts.e2e.ts` (new): the owner comments on a row, a participant (by its bottom box) and a
      message; the agent's `comments` names all three; version 2 inserts a row and a message above them and renames the
      participant; the pins sit on the right ones. The same by keyboard for one row.
- [ ] 6.2 `apps/e2e/src/phone.e2e.ts`: a tap on a row and on a message opens the composer for it; the pin stays at its message
      after the diagram was scrolled sideways; a message with words is at least 24 px high.
- [ ] 6.3 A version plan (minor), then `npm run build`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run e2e`,
      `npm run check:private` and `npx -y @fission-ai/openspec validate --all` green.
