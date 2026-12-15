# Design: comments on list items, and quick decisions

## Context

The open changes define what a comment can sit on (`add-bundle-format` D13, `add-web` D9): a walkthrough block, a
diagram node, diff lines, a requirement or scenario, an OpenSpec heading section, a task, the change. Inside those,
only a text quote narrows the place. Lists are therefore commentable only as a whole:

- in the walkthrough a list is one block (`walk:<step>/<n>`, `packages/format/src/walkthrough/parse.ts`);
- in `proposal.md` and `design.md` the target is the whole heading section (`openspec:design#open-questions`): the
  web renders a section's body as Markdown (`apps/web/src/app/shared/spec/doc-section.component.ts`,
  `spec-markdown.directive.ts`) and only the `<section>` carries `data-cb-target`;
- in a delta spec the requirement or the scenario is the target; scenario steps are list items the web lays out as
  WHEN/THEN rows (`requirement-card.component.ts`, `openspec-view.ts` `scenarioSteps`);
- in `tasks.md` a task (`openspec:tasks#2.3`) is a target, other lists are part of their section.

The owner decided that **every** list in every rendered Markdown document gets item targets, nested items too, and
that the agent can attach **options** to an item so the owner can answer with one pick.

Readers of the new parts:

| Reader                      | What it needs                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------- |
| `@changebook/format`        | item paths in the grammar, item and option parsing, item targets in the index, placement, checks    |
| API (`apps/api`)            | a comment with a choice: validation against the version's index, storage in the log, one per target |
| Web (`apps/web`)            | item targets on rendered `<li>`s, the decision control, the open-decision count                     |
| CLI (`packages/cli`)        | item places, decisions in `comments`, `refs --items`                                                |
| Skill (`plugin/skills/...`) | the option syntax and what to do with a decision                                                    |

## Goals / Non-Goals

**Goals:** a stable, checkable address for every list item; comments on items that survive into later versions
where the item still exists; a decision syntax an agent writes without thinking and that still reads well on GitHub
and in `openspec` tooling; a pick that is an ordinary thread (drafts, reviews, replies, `address` all work
unchanged); the agent gets the decision as data.

**Non-Goals:** items of tables or of Markdown inside diagrams; several choices per item (multi-select); polls with
several people; changing a sent decision in place; decisions on diff lines, code or diagram nodes (they have no
Markdown body); a new bundle format version.

## Decisions

### D1 An item path after `~`

A list item is addressed by the reference of the target whose Markdown holds the list, then `~` and the item's
path: its position among the target's top-level list items, then for nested items the position inside its parent
item, joined with `.`:

```abnf
item-path    = "~" num *( "." num )                     ; at most 6 levels
walk-ref     = "walk:" slug [ "/" num [ ( "/" node-id ) / item-path ] ]
spec-ref     = "spec:" slug [ "#" slug [ "/" slug ] [ item-path ] ]
openspec-ref = "openspec:" ( "proposal" / "design" / "tasks" ) [ "#" anchor ] [ item-path ]
```

| Reference                               | Resolves to                                                            |
| --------------------------------------- | ---------------------------------------------------------------------- |
| `walk:the-guard/2~3`                    | the third item of the list that is block 2 of step `the-guard`         |
| `walk:the-guard/2~3.1`                  | the first item nested in it                                            |
| `openspec:design#open-questions~2`      | the second top-level item in the body of the design's "Open Questions" |
| `openspec:proposal~1`                   | the first item before the proposal's first heading                     |
| `openspec:tasks#2.3~1`                  | the first item nested under task 2.3                                   |
| `spec:greeting#greet-by-name~2`         | the second item in the requirement's own text (before its scenarios)   |
| `spec:greeting#greet-by-name/no-name~2` | the second step (`- **THEN** …`) of that scenario                      |

`~` is free in the grammar (slugs, task numbers and node ids never hold it), needs no encoding in a Markdown link,
and reads as "inside". Items are allowed after a walkthrough block (not a step, not a node), an OpenSpec document,
section or task, a requirement and a scenario; never after `patch:`, `code:`, `asset:`, a capability, or `bundle`.
`Reference` (`packages/format/src/references/parse.ts`) gets `item?: readonly number[]` on its `walk`, `spec` and
`openspec` variants; `formatReference` writes it back canonically.

_Alternatives_: a new path segment (`walk:s/2/item-3`) collides with node ids (`item-3` is a valid Mermaid id); a
separate scheme (`item:…`) would repeat every parent's grammar; a quote of the item's text (works today) does not
survive an edit of the item and gives the agent no place to print.

### D2 Which items a target has, and their text

The items of a target are the list items of **its own body**, counted in document order:

- a walkthrough block: the items of the block (a list block, or lists inside a blockquote block);
- an OpenSpec section: its body up to the next heading of **any** depth (as the web cuts sections, `docView`), so a
  sub-section's lists belong to the sub-section; the document itself: the text before its first heading;
- a requirement: its text before its first scenario; a scenario: its body (its WHEN/THEN lines are items);
- a task: the items nested under it. In `tasks.md` a task line is never an item of its section: tasks keep their own
  references, and numbering skips them.

Top-level items are counted **continuously through the body**: a section with two lists has items 1–3 and 4–5, not
"list 2, item 1" (decided by the owner). The number is the position, not the number an ordered list displays
(`3.` in a list that starts at 3 is still `~1`). Items of an option list (D4) are never items.

An item's **text** (its snapshot, D13 of `add-bundle-format`) is what a reader sees of it, nested items included,
option lists left out: `plainText` of the item token (`packages/format/src/markdown/lex.ts`). A parent's text
therefore changes when a child changes; that is what a reader of the parent sees too, and it keeps the web's quote
search (the DOM text of the `<li>`) and the server's quote check on the same text.

One function, `listItems(markdown, { tasks })` in a new `packages/format/src/markdown/items.ts`, answers the items of
a Markdown text as a tree (`{ path, text, line, options? }`) from `marked`'s tokens; the walkthrough, OpenSpec and
index code all use it, and the web numbers its `<li>`s by the same rule (D6), checked by a shared fixture.

### D3 Item targets in the index, labels and placement

`indexBundle` (`packages/format/src/index/build.ts`) adds a target of the new kind `item` for every item: its
canonical reference, its text, and the label "Item 3 of 'Open Questions'" (nested "Item 3.1 of …"; in the
walkthrough "Item 2 of block 3 of 'The guard'"; for a scenario "Step 2 of scenario 'No name'"). Resolution
(`index/resolve.ts`) answers `unresolved-reference` with the count of items there is ("'Open Questions' has 4
items"). `INDEX_VERSION` becomes 2; the API rebuilds stored indexes on reading (`apps/api/src/app/bundles/store.ts`
already compares it).

`placeAnchor` (`packages/format/src/anchors/anchor.ts`) places an item anchor in this order:

| Result     | When                                                                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `same`     | the reference resolves (the parent first placed as today) and the item's text equals the snapshot                                                                                   |
| `moved`    | an item with equal text in the placed parent (nearest to the old path), else in another target of the same document or step; or the parent itself moved                             |
| `changed`  | the item most similar to the snapshot in the placed parent, if word-level similarity (jsdiff `diffWords`, already a dependency) is at least 0.6; else the same path, if it resolves |
| `outdated` | none of these                                                                                                                                                                       |

The similarity step is new (other targets match by equal text only): items are short and are edited in place while
items before them come and go, so "the same path" alone would often name a neighbour. A quote is then searched in the
placed item as today. Options of a decision (D7) take part: an anchor whose `options` differ from the placed item's
options is at most `changed`.

### D4 Options are a list of `( )` lines right under what they answer

```markdown
- Should `publish` refuse a bundle without a walkthrough?
  - ( ) Yes, refuse it
  - (\*) No, warn only

The cache could live in memory or on disk.

- ( ) In memory
- ( ) On disk
```

An **option list** is a bullet list (`-`, `*` or `+`) whose every item is one line starting with `( ) ` or `(*) `
followed by the option's words (inline Markdown, no links, no images, no nested list). `(*)` marks the option the
author **recommends**: at most one per list, and it is not a pick (decided by the owner). It belongs to:

- the **list item** it is nested in (the first example);
- at the top level of a walkthrough step, the **block right before it** (the paragraph in the second example); the
  option list is not a block of its own, so block numbers do not count it;
- at the top level of an OpenSpec section, the **section** (a design decision `D3 …` asks by putting its options at
  the end of its body); likewise the requirement for a requirement's own text.

Each option gets an id: the slug of its words (`add-bundle-format` D8), unique within the list, and
`recommended: true` when marked `(*)`. 2 to 6 options, each 1–80 characters. A scenario has no options (its items are WHEN/THEN steps).

Why this syntax: on GitHub, in an editor, and in `openspec` tooling it renders as a list of `( ) …` bullets, which
anyone reads as "pick one" (and `(*)` as the marked one); it is plain CommonMark, so `marked` lexes it with no extension and `npx
@fission-ai/openspec validate` sees an ordinary list (this design's open questions used it before the owner
answered them). An agent writes it
the way it would write a list of choices anyway.

_Alternatives_: GFM task lists (`- [ ] Yes`) render as checkboxes, read as "do all of these", and collide with
`tasks.md`; an HTML comment (`<!-- options: … -->`) is invisible on GitHub and raw HTML is warned about; a fenced
block (` ```options `) is heavy for two words and shows as code; an `Options: Yes | No` line merges into the item's
paragraph in plain Markdown and is ambiguous with prose.

### D5 Checks of option lists

`checkBundle` (`packages/format/src/checks/content.ts`) checks every option list in `walkthrough.md` and the OpenSpec
documents, with findings at the list's line:

| Code                 | Severity | When                                                                                        |
| -------------------- | -------- | ------------------------------------------------------------------------------------------- |
| `option-list-mixed`  | error    | some items of a list start with `( )` or `(*)` and others do not                            |
| `option-list-orphan` | error    | an option list with nothing before it to answer (first in a step, a scenario, a table cell) |
| `option-list-twice`  | error    | a second option list for the same target                                                    |
| `option-count`       | error    | fewer than 2 or more than 6 options                                                         |
| `option-duplicate`   | error    | two options with the same id                                                                |
| `option-text`        | error    | an option that is empty, longer than 80 characters, has a link, an image or a nested list   |
| `option-marked`      | warning  | `(x)` instead of `( )`: options are never pre-picked                                        |
| `option-recommended` | error    | more than one `(*)` in one list                                                             |

### D6 The web: items are targets, the whole list stays reachable

Rendering (`apps/web/src/app/shared/render-markdown.ts`) gets an option `target`: after sanitizing, it walks the
`<li>`s, numbers them by D2's rule from the DOM (top-level `<li>`s in document order, nested ones by their parent),
and gives each `data-cb-target="<target>~<path>"` and `data-cb-label`. Option lists are recognised by the same pass
(a `<ul>` whose every `<li>` starts with `( )`) and replaced by an empty `<div data-cb-decision="<target>"
data-cb-options="<json of id and label>">` slot (D8). Callers pass the target: `walk-block.component.ts` (the
block's `walk:` reference), `doc-section.component.ts` through `spec-markdown.directive.ts` (the section's reference,
with the count of items in earlier Markdown runs of the same section as an offset, since `tasks.md` sections are cut
into runs around task rows), `requirement-card.component.ts` (the requirement body, and each scenario step row as
`<scenario>~<n>`), and the task rows (nested items under a task).

Comment mode (`apps/web/src/app/shared/comments/`) needs few changes, since an item is just a target: the innermost
target wins, so hovering an item outlines the item; the whole list or section stays reachable by its own padding,
its heading or marker gutter, and by keyboard (Tab reaches the list before its items). `labels.ts` names items
("Item 3 · Open Questions", "Item 2 · ¶ list · The guard"). A selection that starts in one item and ends in another
of the same list no longer says "Select within one part": `pickOfSelection` (`dom.ts`) takes the **nearest target
holding both ends** (the list block or the section), as it did before items existed.

### D7 A pick is a comment with a choice

A decision is an ordinary thread with one extra field:

```ts
// packages/format/src/anchors/anchor.ts: the anchor keeps the options as they were
interface Anchor {
  /* version, target, quote?, snapshot as today */ readonly options?: readonly Option[];
}
interface Option {
  readonly id: string; // slug of the words, D4
  readonly label: string; // the words, plain text
  readonly recommended?: boolean; // marked (*) by the author, D4
}
// packages/format/src/contract/comments.ts
interface Thread {
  /* as today */ readonly choice?: {
    readonly option: string;
    readonly label: string;
  };
}
```

- `POST /api/bundles/:id/comments` takes `choice: { option }`; then `body` may be left out (the optional note). The
  server resolves the target in that version, refuses a target without options (422 `no-options`) and an unknown
  option id (422 `unknown-option`, details: the ids there are), stores `anchor.options` from the index (like the
  snapshot, never from the client) and the choice with its label.
- Only a person (a session) picks; a choice from a token is refused (422 `choice-from-agent`). Agents ask, people
  decide.
- **One choice per item**: while the caller has a draft decision on the target, or an open (not resolved) decision
  thread of anyone is placed on it in that version, a second pick is refused (409 `decision-exists`, details: the
  thread id); the web then changes the existing draft instead. A resolved decision allows a new pick: that is how an
  agent asks again (it resolves the old thread with a reply and keeps or changes the options).
- **Changing and withdrawing** before sending: `PATCH /api/bundles/:id/comments/:cid` (own drafts) takes `{ body?,
choice? }` (at least one); withdrawing deletes the draft (`DELETE`, as today). After the review is sent the choice
  is fixed; a change of mind is a reply in the thread (decided by the owner).
- Storage (`apps/api/src/app/bundles/log.ts`): the `comment` line gets `choice?: { option, label }`, the
  `comment-edited` line gets `body?` and `choice?`; `threads.ts` folds them; the anchor schema's new `options` is
  optional, so existing logs read as before.

### D8 The decision control

In place of the option list the web shows a small segmented control under the item (or under the paragraph, or at
the end of the section): the options as quiet buttons in a row (wrapping on phones), `role="radiogroup"`, each a
`role="radio"`. It works **outside comment mode too**: picking is the point of the feature, and the control is
plainly a control. One shared part (`apps/web/src/app/shared/comments/decision-slots.ts`, kept in sync with the
threads store like `pins.ts`) fills every `[data-cb-decision]` slot of a rendered root:

- **Open**: the options on paper with Edge borders, and a small Mist "Decide" before them.
- **Recommended** (any state): the author's `(*)` option carries a small "recommended" after its words in Label
  type (12.5px 500) and Mist, with a lucide `thumbs-up` at 14px in Mist; no fill, no border change, never pencil
  (DESIGN.md "The Pencil Is The Reviewer Rule": the recommendation is the agent's, not the owner's). Its
  `aria-label` adds "recommended".
- **Picked, draft**: the chosen option in Pencil Tint with a dashed pencil border (a draft, DESIGN.md "Threads and
  Pins"), a pin on the item, and "Add a note" (opens the composer on that draft's body). Picking another option
  changes the draft; picking the chosen one again withdraws it (after a toast with Undo, as deleting a draft does).
- **Sent**: the chosen option solid in pencil with a check, the others in Mist; read-only. The thread's pin opens it.
- **Answered by a version** (the thread resolved): the control shows the choice and "answered in vN".

Pencil only marks the owner's own pick (DESIGN.md "The Pencil Is The Reviewer Rule"); the open control is ink on
paper. Keys: Tab reaches the group, arrows move between options, Space or Enter picks. A thread with a choice shows
the choice as a line at its top ("Picked: Without authentication") in `thread-card.component.ts`, the composer of a
decision shows the options, and the review dialog lists a decision as "Item 3 · Open Questions → Without
authentication".

### D9 Placement of a decision

A decision thread is placed like any thread on an item (D3). When the placed target has options again, the control
there shows the pick (for `same` and `moved`); when the options changed (`changed`), the control is open again and
the thread shows "the options changed since vN" with its old choice, so the owner can pick anew after resolving it.

### D10 The agent reads decisions

`packages/cli/src/lib/places.ts` names items for an agent: `design "Open Questions", item 3`, `proposal "What
Changes", item 2.1`, `walkthrough step "The guard", list 2, item 3`, `spec greeting / Requirement 'Greet by name',
item 2`, `spec greeting / Scenario 'No name', step 2`, `task 2.3, item 1`. `formatThread` prints a decision after
the reference line:

```text
c_7k2qm4xd9a  open  design "Open Questions", item 1
  ref: openspec:design#open-questions~1
  decision: Should `publish` refuse a bundle without a walkthrough?
    ( ) Yes, refuse it
    (x) No, warn only        <- picked (recommended)
  Owner:
    Warnings are enough while agents learn the format.
```

`--json` keeps the contract's thread (with `anchor.options` and `choice`) and adds a convenience field per thread:
`decision: { question, options: [{ id, label, recommended, chosen }], chosen, recommended }`; an option the
author recommended prints as `(*)` when it is not the pick, and the pick as `(x) … <- picked (recommended)`. `changebook refs --items` lists item targets
(left out by default: there can be many) and marks those with options (`decision: Yes | No (*)`), so an agent can check
what it declared.

The agent handles a decision like a change request: it carries the choice out (code, story, spec), rewrites the item
as decided ("Decided: warn only.") and removes the option list, then `changebook address <id> "<what it did>"`.
The skill (`plugin/skills/changebook/SKILL.md`, `references/feedback.md`, `references/walkthrough.md`,
`references/references.md`) teaches the syntax, when to offer options (a question with 2–6 clear answers; never to
ask for approval of the whole change), when to recommend (mark `(*)` when it has a reason to prefer one answer
and says the reason in the question; never when the answers are a matter of taste), and this loop.

### D11 Open decisions at a glance

A decision of a version is **open** when no decision thread is placed on its target in that version (`same`,
`moved`; a draft of this session counts as answered, a `changed` one does not). The web computes it from the index
(targets with options) and the threads store (`apps/web/src/app/data/threads.store.ts`), and shows it in three small
places:

- the Feedback tab (`features/feedback/feedback-tab.component.ts`, `feedback-groups.ts`) gets an "Open decisions"
  group first, each row jumping to its control;
- the feedback bar and the comment-mode banner (`shared/comments/feedback-bar.component.ts`) add "· 2 open
  decisions" in Mist;
- the review dialog (`review-dialog.component.ts`) says "2 decisions are still open" above the verdicts, without
  blocking (decided by the owner).

The CLI does not count: the agent needs the answered ones, which `comments` lists.

## Risks / Trade-offs

- **Item numbers shift** when an item is inserted above → placement follows by text and similarity (D3); references
  to items in the story are rare, they are what comments use (as block numbers are).
- **The DOM and the format must number items alike** → one rule (D2), a shared fixture (`@changebook/format/testing`)
  of Markdown with nested lists, blockquote lists, ordered lists with a start, task rows and option lists, and specs
  on both sides that compare their numbering with it.
- **Whole lists are harder to point at** once every item is a target → the list's own padding, heading and keyboard
  still reach it, and a selection across items quotes on the list (D6).
- **A literal `( )` list that is not meant as options** now becomes a decision → rare in prose; `changebook check`
  lists it as a decision in `refs --items`, and the skill says to write `\( )` for a literal one. Acceptable.
- **The example bundles change** (an open question with options in `examples/hello-bundle`'s `design.md`) → the
  format groundwork updates them and every package's specs that count their targets before the parallel work starts.

## Decided with the owner

1. **A sent pick is fixed**: a change of mind is a reply in the thread (D7, D8).
2. **The agent may recommend one option** with `(*)`; the web shows a quiet "recommended" beside it (D4, D5, D7, D8,
   D10).
3. **Items are numbered continuously** through a section, not per list (D2).
4. **The review dialog only shows the count** of open decisions, without asking before sending (D11).
