# Proposal: comments on table rows and on the parts of diagrams

## Why

A comment on a table goes on the whole table. A comment on a sequence diagram goes on the whole diagram. The owner has
to write "the third row" or "the second arrow from the API", and the agent has to guess which one is meant. List items
had the same problem, and `add-list-items-and-quick-decisions` solved it by making every item a place of its own. This
change does the same for table rows and for the parts of diagrams.

Boxes of flowcharts, class and state diagrams are places already. The code ties this to something else: a diagram can
be commented on only if its boxes can carry `click` links. Sequence diagrams have no `click` links in Mermaid, so they
were left out, although the drawn picture tells exactly which line is which message.

## What Changes

- **Every table row is a place** (D1, D2), in the walkthrough and in every OpenSpec document: `walk:the-guard/2~r3`,
  `openspec:design#context~r5`. Rows have a count of their own, so the numbers of list items and all existing comments
  stay as they are. The header row picks the whole table.
- **Every participant, message and note of a sequence diagram is a place** (D3 to D5): `walk:login/1/api`,
  `walk:login/1~m4`, `walk:login/1~n1`.
- **The entities of ER diagrams are places** (D3, D6), and so are the boxes of C4, architecture, requirement, kanban and
  block diagrams. All of them carry their own name in Mermaid's SVG.
- **"Can be commented on" and "can have links" are two things** (D3). `click` lines work where they work today.
- **What cannot be found for certain is not a place** (D5): if the drawn messages do not match the messages read from
  the source, no message is marked and the comment stays on the whole diagram. A comment never lands on a wrong arrow.
- **Comments find their row or message again in the next version** (D7, D8), when others are inserted, removed, moved or
  reworded, and when a participant gets another id or another name.
- **The web, the CLI and the skill know the new places** (D9 to D11): outline, pin, composer and keyboard; a tap on a
  phone; the words in `changebook comments`; `changebook refs --items`.

Not part of it (D12): the arrows of flowcharts, class, state and ER diagrams, the frames of sequence diagrams (`alt`,
`loop`), and diagrams whose SVG names nothing (pie, gantt, timeline and others). They keep the comment on the whole
diagram.

## Capabilities

### New Capabilities

None. Every part extends a capability of the open changes.

### Modified Capabilities

- `bundle-references` (`add-bundle-format`): rows, messages and notes in the grammar; box ids with any characters; the
  new targets in the index.
- `comment-anchors` (`add-bundle-format`): anchors on rows and parts, and how they follow into later versions.
- `web-comments` (`add-web`): rows and diagram parts in comment mode, with mouse, keyboard and finger.
- `cli-bundles` (`add-cli`): `refs --items` lists them.
- `cli-server` (`add-cli`): `comments` names them.
- `agent-skill` (`add-agent-skill`): what can be commented on in tables and diagrams.

## Impact

- `packages/format`: the grammar (`src/references/parse.ts`), table rows (`src/markdown/rows.ts`, new), the readers of
  sequence and ER diagrams (`src/walkthrough/sequence.ts` and `boxes.ts`, new; `mermaid.ts`), the parsers, the index
  (`INDEX_VERSION` 5), the anchors (`src/anchors/follow.ts`, new; `anchor.ts`), two shared fixtures.
- `apps/web`: `render-markdown.ts`, `walk/mermaid.ts`, `spec/*`, `comments/*`, `styles.css`.
- `packages/cli`: `places.ts`, `refs.ts`; the rebuilt `plugin/bin/changebook`.
- `apps/api`: no change of code. Its specs show the rebuilt index, the snapshots and the placement.
- `plugin/skills/changebook`, `docs/design/DESIGN.md`, `packages/format/README.md`, `apps/e2e`.
- No new dependency. The formats of a bundle (1 and 2) stay.
