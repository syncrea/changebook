# Design: comments on table rows and on the parts of diagrams

## Context

A comment sits on a **target**: a reference (`walk:the-guard/2`) that the index of a version resolves. Today a target
inside a walkthrough block is a list item (`~3.1`) or a box of a diagram (`/api`). Three places in the code decide what
can be commented on:

- `packages/format/src/references/parse.ts` and `src/index/{build,resolve}.ts`: which references exist.
- `packages/format/src/walkthrough/mermaid.ts`: `LINKABLE_DIAGRAMS` names the kinds whose boxes can have `click` links.
  `scanNodes` reads the boxes of any diagram as if it were a flowchart. For a sequence diagram it answers every word it
  finds (`loop`, `every` and `minute` are "nodes" of the index today).
- `apps/web/src/app/shared/walk/mermaid.ts`: `findNodes` looks for the boxes in Mermaid's SVG, and stops at once when
  the kind is not linkable.

### What Mermaid 12.2.0 really draws

Rendered for this plan with the pinned Mermaid in Chromium, with the web's settings (`htmlLabels: false`, `strict`).

**Sequence diagrams:**

| Part                | In the SVG                                                                                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Participant, top    | one group per participant with `data-et="participant"` and `data-id="<id>"`, for all eight types (`participant`, `actor`, `boundary`, `control`, `entity`, `database`, `queue`, `collections`). The group's `id` (`root-3`) is a running number over all diagrams of the page |
| Participant, bottom | the box is drawn a second time below. It has no `data-` attribute. The id is in `name` for six of the eight types; `database` and `queue` have nothing. For boxes the bottom one comes **before** the top one in the document                                                 |
| Message             | no group. In source order, flat in the `<svg>`: one `text.messageText` per line of words, then the arrow with the class `messageLine0` or `messageLine1`, with `data-et="message"`, `data-from`, `data-to` and `data-id="i<n>"`                                               |
| `data-id` `i<n>`    | counts every statement (messages, notes, activations, `alt`, `end`), so it is not the number of the message                                                                                                                                                                   |
| Message to oneself  | the arrow is a `<path>` instead of a `<line>`, otherwise the same                                                                                                                                                                                                             |
| Same words twice    | two messages "404" are two arrows, in source order. Nothing else tells them apart                                                                                                                                                                                             |
| No words            | a `text.messageText` with an invisible character, then the arrow                                                                                                                                                                                                              |
| `<br/>` in words    | several `text.messageText` before one arrow                                                                                                                                                                                                                                   |
| `autonumber`        | after the arrow one more `<line>` of no length and a `text.sequenceNumber`                                                                                                                                                                                                    |
| Activation          | a `rect.activation0` of its own. The arrows do not change                                                                                                                                                                                                                     |
| Note                | a group with `data-et="note"`, in source order                                                                                                                                                                                                                                |
| `alt`, `loop`, …    | a group with `data-et="control-structure"` in the order in which the frames **end**, with lines, a label and the condition. `rect` frames are a plain rectangle                                                                                                               |

**Other kinds:**

| Kind                                            | In the SVG                                                                               | A dependable handle |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------- |
| `erDiagram`                                     | entity: group `…-entity-<name>-<n>`, the name as written, with spaces, dots and umlauts  | yes                 |
| `C4…`, `requirementDiagram`, `kanban`, `block…` | box: group `…-<name>`                                                                    | yes                 |
| `architecture-beta`                             | service: group `…-service-<name>`; groups and junctions have no id                       | services only       |
| `flowchart` arrows                              | path `…-L_<from>_<to>_<n>`; the second arrow between the same two boxes got `2`, not `1` | half                |
| `stateDiagram` arrows, `classDiagram` relations | `…-edge<n>`; `…-id_<from>_<to>_<n>`                                                      | half                |
| `gantt`                                         | bar and words are two elements; tasks without an id get `task<n>`                        | half                |
| `mindmap`, `timeline`, `journey`                | numbers in drawing order                                                                 | no                  |
| `pie`, `quadrantChart`, `gitGraph`              | nothing that names a part                                                                | no                  |

The web's sanitizer (DOMPurify, `ALLOW_DATA_ATTR: false`) removes every `data-` attribute today, before anyone reads it.

**Rows:** `marked` writes a table as `<thead>` and `<tbody>`, also inside list items and quotes. A pin on a `<tr>` goes
to its last cell already (`comments/pins.ts`, made for diff rows).

## Goals / Non-Goals

**Goals:** a place for every table row and for the parts of a sequence diagram; a comment that is on a wrong row or
arrow never happens; comments follow into the next version; everything that has a place today keeps it.

**Non-Goals:** places for single cells (a quote does that); arrows of flowcharts; comments in the full-screen figure
viewer; new links in diagrams; a new bundle format; a parser of all of Mermaid.

## Decisions

### D1 A letter after `~` says what is counted

A list item is `~3.1`. A part of another kind is `~`, one letter and a number:

```abnf
part         = "~" ( "r" / "m" / "n" ) num          ; row, message, note
item-path    = "~" num *( "." num )                 ; as before
walk-ref     = "walk:" slug [ "/" num [ "/" box-id / item-path / part ] ]
spec-ref     = "spec:" slug [ "#" slug [ "/" slug ] [ item-path / "~r" num ] ]
openspec-ref = "openspec:" doc [ "#" anchor ] [ item-path / "~r" num ]
```

| Reference                    | Is                                                         |
| ---------------------------- | ---------------------------------------------------------- |
| `walk:the-guard/2~r3`        | the third row of the table that is block 2                 |
| `openspec:design#context~r5` | the fifth table row in the design's "Context"              |
| `openspec:tasks#2.3~r1`      | the first row of a table under task 2.3                    |
| `walk:login/1/api`           | the participant `api` (the form boxes have today)          |
| `walk:login/1~m4`            | the fourth message of the sequence diagram that is block 1 |
| `walk:login/1~n1`            | its first note                                             |

`Reference` gets `part?: { kind: 'row' | 'message' | 'note', n: number }` on its `walk`, `spec` and `openspec` variants,
and never together with `item` or `node`. Files named `a~r3` stay what they are: `patch:`, `code:` and `asset:` read
`~r3` as part of the path, as today.

_Rejected_: counting rows among the list items (`~7`): it would move the places of existing comments. `/row-3` and
`/message-4`: these are valid ids of boxes. A path into the table (`~r3.2` for a cell): a quote names the words.

### D2 Rows are counted through the whole text of their target

The rows of a target are the **body rows of every table** in its own text, in document order, counted on from table to
table, as list items are (`add-list-items-and-quick-decisions` D2). "Own text" is cut the same way: a section up to the
next heading, a requirement up to its first scenario, a task what is nested under it. Tables in list items and quotes
count too: a row in a list item belongs to the block or section, not to the item (`~r2`, never `~3~r2`).

- **The header row is no place.** A click on it picks the whole table (in the walkthrough) or the section. So the whole
  table stays easy to reach, also with a finger.
- A row's **text** (its snapshot) is its cells joined by tabs, as `plainText` writes a table today. Its **name** is the
  text of its first cell.
- One function, `tableRows(markdown)` in `packages/format/src/markdown/rows.ts`, answers `{ n, name, text, line }`. The
  parsers put them on blocks, sections, documents, tasks, requirements and scenarios, beside `items`.
- **The web marks rows only when it shows the same ones as the format**: it cuts a document into its own parts, and a table
  with odd indentation (right under a task's words, without its indentation) can end up in another part. Then those rows
  stay without a place rather than on a wrong one, and a comment goes on the section or task.

### D3 Two lists: what can be linked, what can be commented on

`LINKABLE_DIAGRAMS` keeps its meaning: `click` lines work in flowcharts, class and state diagrams. A second list says
what the parts of a kind are:

| Kind                                                                              | Boxes (`/id`)     | `~m`, `~n`      |
| --------------------------------------------------------------------------------- | ----------------- | --------------- |
| `flowchart`, `graph`, `classDiagram`, `stateDiagram`, `stateDiagram-v2`           | as today          |                 |
| `sequenceDiagram`                                                                 | participants      | messages, notes |
| `erDiagram`                                                                       | entities          |                 |
| `C4…`, `architecture-beta`, `requirementDiagram`, `kanban`, `block`, `block-beta` | boxes with a name |                 |
| every other kind                                                                  | none in the web   |                 |

`Diagram` gets `commentable: boolean` and, for sequence diagrams, `messages` and `notes`. `nodes` stays the list of
boxes, now read by a reader made for the kind. For every other kind `nodes` stays what the old scan answers, so a
reference that resolved in a stored bundle still resolves; the web marks nothing there, as today.

### D4 A small reader for sequence diagrams

`src/walkthrough/sequence.ts` reads the source line by line, without Mermaid (the format has no dependency on it, and the
server and the CLI need the same answer). A message is `{ n, from, to, text, offset }` (`text`: its words), a note
`{ n, over, text, offset }`; `offset` is the line in the diagram's source, as for `click` lines.
A prototype of about 40 lines was compared with Mermaid's own parser and with the SVG in nine sources (aliases, all
arrows, activations, `create` and `destroy`, `box`, nested frames, `autonumber`, links, participant types, umlauts, ids
with spaces): participants, names, messages and their order were equal in all nine. It has to know these rules:

- `;` ends a statement like a new line, also on the first line. `#35;` and `#lt;` are characters, any other `#` starts a
  comment up to the end of the line. `%%` is a comment only at the start of a line; inside a message it is text.
- An id with a space cannot have an alias: Mermaid reads `participant Le Client as Mr Client` as one long id.
- A participant that is never declared exists from its first message or note on.
- `wrap:` at the start of the words is not a word. `<br/>` is a space.

The text of a message is `login page → API: signature` (the names as drawn), so a thread reads well on its own. The text
of a note is its words, the text of a participant its name.

_Rejected_: Mermaid's parser in the format. It is several MB and needs a DOM stub; the CLI already loads it apart for
that reason. _Rejected_: reading the messages from the SVG only. The server and the CLI have no SVG.

### D5 The web marks messages only when all of them agree

`finishDiagram` (`apps/web/src/app/shared/walk/mermaid.ts`) learns to find the parts:

1. The sanitizer keeps four more attributes, by name: `data-et`, `data-id`, `data-from`, `data-to`. They are plain text;
   `finishDiagram` reads them and then removes them. Every other `data-` attribute is still refused, so a bundle cannot
   write a target itself.
2. **Participants**: the group with `data-et="participant"` and the participant's `data-id`. The box at the bottom, where
   it has a `name`, is a **second handle** (`data-cb-twin`): a click on it picks the participant, but it gets no pin and
   no stop of the Tab key, and jumping to a thread goes to the top. A bottom box without a name (`database`, `queue`)
   stays part of the whole diagram.
3. **Messages**: the arrows (`data-et="message"`) in document order against the messages of D4. Only when the **number**
   and, for each, **from and to** are equal are they marked. One difference and none is marked: the comment then goes on
   the whole diagram, as today. Each message gets a group around its words, its arrow and its number, with an invisible
   area as first child, so the space between words and arrow can be hit. The area comes from the numbers in the SVG
   (`x1`, `x2`, `y1` of the arrow, `y` of the words), so it needs no layout; words that are wider than the arrow are hit
   by themselves.
4. **Notes**: the same rule with the groups `data-et="note"`, by number.
5. **Entities and other boxes**: the group whose id ends in the name, per kind, as `nodePattern` does today. A box that is
   not found is not marked; the others are.

A shared fixture (`packages/format/src/testing/diagram-fixture.ts`) holds the nine sources and what they must give. The
format's spec reads them; the web's spec renders them with the pinned Mermaid and compares. An update of Mermaid that
changes the SVG fails there. In the browser the rule of step 3 protects what the fixture does not know.

### D6 Box ids can hold any character

A box id in a reference is `[A-Za-z][A-Za-z0-9_-]*` today. Participants and entities are named `1`, `Müller`, `a.b` or
`Delivery Address`. The id becomes one percent-encoded segment (`encodeNode`): letters, digits, `_`, `-` and `.`
stay, everything else is encoded:
`walk:data/1/Delivery%20Address`. Ids of today are written as before. The readers of flowcharts, class and state
diagrams do not change.

### D7 Rows and messages follow by comparing the two lists

An item is followed by its text alone. That is not enough here: two messages can both say "404", and rows are often
rewritten in one cell. So the old list and the new list are compared as a whole, like two files in a diff
(`diffArrays` of `diff`, already a dependency). First the parent is placed as today (the block, the section). Then the
first rule that fits:

| Rule                                                                                                                                                                  | Result                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1. The comparison pairs the row or message with an equal one                                                                                                          | `same`, or `moved` when its number changed |
| 2. An equal one is somewhere else in the list (reordered); for a row also in another table of the same document or step                                               | `moved`                                    |
| 3. Row only: exactly one row has the same first cell, before and after                                                                                                | `changed`                                  |
| 4. The most similar one (words, at least 0.6) that has no partner yet, first between the same neighbours, then anywhere. Messages only when one end is still the same | `changed`                                  |
| 5. The rows before and after it still stand, and exactly one new one stands between them. Messages only when one end is still the same                                | `changed`                                  |
| 6. Nothing fits                                                                                                                                                       | `outdated`                                 |

Two messages are **equal** when their words and both ends are equal; two rows when all cells are equal; two notes when
their words and the participants they stand over are equal. There is no "else the same number", which list items have: it
would put the comment on a deleted row onto its neighbour. `outdated` is honest, and the thread still shows the old text.

What a prototype gave for the cases asked about:

| Next version                                              | Row        | Message                        |
| --------------------------------------------------------- | ---------- | ------------------------------ |
| one inserted above                                        | `moved`    | `moved` (the second "404" too) |
| reordered                                                 | `moved`    | `moved`                        |
| reworded                                                  | `changed`  | `changed`                      |
| first cell and all others rewritten, neighbours as before | `changed`  |                                |
| sent to another participant                               |            | `changed`                      |
| deleted                                                   | `outdated` | `outdated`                     |
| deleted, and the next one rewritten                       | `outdated` |                                |

Three things keep a comment off a wrong row (found while building):

- A new row that fits **another** old one better is not taken: it is equal to that one, has its first cell, or is more
  similar to it. Without this, a deleted row would hand its comment to a similar row that was only reworded.
- Rule 2 looks into other tables only when the earlier version had the row nowhere else. An equal row that was already
  there is another row.
- Rule 5 needs at least one neighbour that still stands. The only row of a table, fully rewritten, is `outdated`.

"One end is still the same" does not look at the direction: a message that was turned round is `changed`, not `outdated`.
When the placed block holds no table (or no messages) at all, the only block of the step that does is taken instead.

The rules live in one pure function, `follow(old, at, new, how)`, in `packages/format/src/anchors/follow.ts`. List items
keep `placeItem` untouched, so no existing comment moves.

### D8 A participant is the same by its id, else by its name

To compare messages, the participants of both versions are paired first: by id, and those left over by the name they show
(when only one has it). `P as login page` that becomes `Page as login page` is the same participant, and so is
`W as Web app` that becomes `W as Browser`. A message between renamed participants is therefore still **equal**: it is
`same`, not `changed`.

A comment on a box itself: the block that continues its diagram, then the id in it; else the id in any diagram of the step
(as today); else, new, the only box with the same name (`moved`); else `outdated`. The new step also helps boxes of flowcharts, which are `outdated` today when their id
changes. "The only box with the same name" means a new one: a box that was there before with the same name is another box.

The block comes first even when the old reference still resolves. When a diagram with a box of the same id is put above
the commented one, the comment now stays with its own diagram; until now it went to the new one. Otherwise no comment that
was found before is placed elsewhere.

### D9 Index, compatibility

- `INDEX_VERSION` becomes 5. The server rebuilds stored indexes on their next read (`apps/api/src/app/bundles/store.ts`),
  as for the changes before.
- New target kinds: `row`, `message`, `note`. Participants and entities are `node`, with the labels "Participant 'API'"
  and "Entity 'ORDER'".
- **Existing comments** keep their reference and their place: list items, boxes and blocks are numbered as before. A
  comment on a whole table or a whole sequence diagram stays there.
- **Stored bundles** are not touched, and the **bundle formats (1 and 2) stay**: nothing new is needed in a bundle.
- **Old CLI, new server**: `changebook comments` already refuses an index of another version and says
  `update the plugin: changebook self-update`. Publishing works as before. **New CLI, old server**: it says
  `update the server`. A story that links to `~r3` does not resolve there; the skill says to link rows and messages
  rarely.
- An old web page that is still open reads the new index after a reload, as with every release.

### D10 In the web

**Rows.** `renderMarkdown` numbers the `<tr>`s of every `<tbody>` in document order (`data-cb-target="<target>~r<n>"`),
with `rowOffset` where a target's text is cut into several pieces (task rows, a scenario's steps), as `itemOffset` does
for items. A shared fixture compares it with `tableRows`. The outline lies inside the row and the picked row takes the
Pencil Tint, as diff rows do. The pin sits in the side margin at the height of its row; on phones it sits on the row's
right end, half in the margin.

**Messages and notes** get a pencil rectangle of 2 px around words and arrow, and the Pencil Tint when picked. The glow
that boxes have looks weak around thin letters, so it is not used here. **Participants and entities** look like every
other box: the glow, and the pin at the top right corner.

**Keyboard.** Tab goes to the table or the diagram first, then through its rows or parts, in reading order (participants,
then messages and notes from top to bottom). Enter opens the composer.

**Phones.** A tap already becomes a click on the innermost target (`target-picker.ts` needs no change). It only needs
something big enough to hit. Measured in the mockup: rows 55 px, messages 34 px. A wide diagram is drawn 560 px wide on a
phone, which makes a diagram of 1000 px small. A sequence diagram is therefore never drawn below **three quarters** of
its own size there; it scrolls sideways, as today. A message with words is then about 30 px high (24 px is the usual minimum).

**Pins in a diagram that is scrolled sideways** are placed without the scroll offset today (`placePin` in
`comments/pins.ts`: read in the code, not tried). This change adds it, since wide sequence diagrams would show it.

**The full-screen viewer** stays for looking only. Nothing in it can be commented on, as today
(`figure-viewer.component.ts` removes the marks; it learns the new ones).

**A quote** inside a row or a message works as in an item. Words that lie in two rows quote on the table, words in two
messages on the diagram.

### D11 What the places are called

| Where          | Row                                                                                | Message                                                                                    | Participant                                                        |
| -------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Web            | `Row 3 'Counter went down' · What the server refuses`                              | `Message 4 'signature'`; without words `Message 4, API → store`                            | `Participant 'API'`                                                |
| `comments`     | `walkthrough step "What the server refuses", table 2, row 3 ("Counter went down")` | `walkthrough step "The browser signs", diagram 1, message 4 (login page → API: signature)` | `walkthrough step "The browser signs", diagram 1, participant API` |
| `refs --items` | `walk:…/2~r3  Row 3 'Counter went down' of block 2 of '…'`                         | `walk:…/1~m4  Message 4 'login page → API: signature' of block 1 of '…'`                   | listed without `--items`, like every box                           |

`changebook refs` leaves rows, messages and notes out unless `--items` is given, as list items: there are many. The
skill's diagram table gets a column "Can be commented on", and one sentence says to put one point in one row.

### D12 What stays without a place

- **The arrows of flowcharts**, and relations in class, state and ER diagrams. (a) The reader of flowcharts knows boxes,
  not arrows; `a & b --> c -- text --> d` needs a real parser, and a wrong guess is a comment on a wrong arrow. (b) The
  numbers in the SVG have gaps, so "the second arrow from a to b" is not certain. (c) The curves are thin and cross each
  other: hard to hit, above all with a finger. Sequence messages have none of these three problems. A comment on the box
  the arrow leaves is close enough. It becomes a backlog entry.
- **Frames** (`alt`, `loop`, `opt`) of sequence diagrams: a comment on the whole diagram quotes their words (Open Questions).
- **Every kind without a dependable name in the SVG**: `gantt`, `mindmap`, `timeline`, `journey`, `pie`,
  `quadrantChart`, `gitGraph` and the rest.

## Risks / Trade-offs

- **The reader and Mermaid can disagree** on a source nobody thought of → the messages are then not marked (D5), and the
  comment goes on the whole diagram. The index still lists the reader's messages; nobody can click them.
- **A Mermaid update changes the SVG** → the fixture spec of the web fails, as `mermaid.spec.ts` does today for boxes.
- **More targets on a page** → Tab has more stops in comment mode. The table or diagram comes first, and Shift+Tab leaves
  it. As with list items.
- **A row in a long table gets a wide label** → the first cell is cut at 28 characters.
- **The parallel change `changed-steps`** edits `walk-view.ts`, `walkthrough-tab.component.ts`, `packages/format/src/index.ts`,
  `docs/design/DESIGN.md` and `docs/backlog.md`. This change adds lines to the last three. Whoever merges second rebases; no
  part depends on the other.

## Open Questions

- Decided by the owner (plan review 1): the frames of a sequence diagram (`alt`, `loop`, `opt`) are no places. A comment on
  the whole diagram can quote their words, and they can be added later without moving anything.
- Decided by the owner (plan review 1): the boxes of C4, architecture, requirement, kanban and block diagrams come now,
  together with ER entities.
