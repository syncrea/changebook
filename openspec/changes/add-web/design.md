# Design: the web

## Context

The API (`add-api`) answers lists, versions with their **index** (the format's targets, references and back-links,
the parsed patch, walkthrough and OpenSpec documents), raw files, comparisons, threads with their placement, and an
event stream. The format library runs in the browser too, so the web resolves references and builds anchors with
the same code as the server. The model for code and look is origami's `apps/web-ui` (Angular 22, standalone, signals,
OnPush, inline templates, Tailwind 4 with design tokens, Geist, `marked` + `dompurify` + `mermaid`, lucide icons), but
without its shared UI library: changebook's few parts live in `apps/web/src/app/shared`.

The look is settled: the owner approved `docs/design/DESIGN.md` and its example page
`docs/design/look-and-feel/index.html` (D14). Where this design says "as in the approved example", the example page
shows the intended layout, sizes and behaviour; the web reproduces it from the data instead of the example's sample
content.

## Goals / Non-Goals

**Goals:** a change reads like a demo, step by step; every reference is one click away and every piece of code knows
where the story mentions it; commenting is pointing; nothing in a bundle can run script or load from elsewhere; usable
by keyboard.

**Non-Goals:** editing bundles in the browser, suggestions that patch code, a mobile-first layout (the laptop comes
first; tablet and phone work the approved example's way, D3, but get no layout of their own), offline use, several
people at once (one owner).

## Decisions

### D1 No server-side rendering

The app is a client-rendered Angular application built with `@angular/build:application` (`outputMode: static`,
no `server` entry) and served by the API as files. SSR would buy a faster first paint and crawlability, neither of
which matters behind a login on a LAN; it would cost `@angular/ssr`, `platform-server` and `express`, a second
server process in the image, and care around everything that needs the DOM (Mermaid, measuring targets for comment
pins, selections, the CSS highlight API), which is most of this app.

### D2 Routes and state in the URL

| Route                  | Page                                      |
| ---------------------- | ----------------------------------------- |
| `/login`               | the passphrase                            |
| `/`                    | the list of changes (`?status=&repo=&q=`) |
| `/c/:id`               | the change at its latest version          |
| `/c/:id/v/:n`          | the change at version n                   |
| `/c/:id/compare/:a/:b` | what changed from version a to b          |

On the change pages, `?tab=walkthrough|changes|spec|feedback` picks the tab and `?ref=<reference>` opens the context
pane at a target (also `?thread=<id>`), so every view is a link the owner can keep or send to an agent. Opening the
pane pushes a history entry, so Back closes it. Data comes through stores (`signalStore` of `@ngrx/signals`, as
`docs/guidelines/angular.md` asks) over a small `fetch` helper (`data/request.ts`); the event stream is one `EventSource` (`data/events.ts`).

### D3 The change view's layout

As in the approved example (`docs/design/look-and-feel/index.html`):

```
┌ app bar (black, Ink): wordmark · breadcrumb (repo › change) ·························· keys (?) ┐
├ header on the ground: title · status chip · facts line (repo/branch, files, +/− bar, open threads)       │
│                       version picker · Compare · Comment (C) · Approve · ⋯                               │
├ tabs: Walkthrough | Changes (12 files, +210 −40) | Spec | Feedback (3 open)                             │
├──────┬─────────────────────────────────┬─────────────────────────────────────────────────────────────────┤
│ rail │ story sheet (64ch)              │ context pane (when a reference is open):                        │
│  1   │ ┌ step line: 2/5 Then the … ↑ ↓ │  head: kind icon · `src/greet.ts` · "Lines 4–8" · Copy ·        │
│  2 • │ │ (sticky)                      │        Open in Changes · ✕                                      │
│  3   │ │                               │  Referenced by: step 2 ¶1 · node 'main' · …                     │
│  4   │ │                               │  the diff of that file, scrolled, the range highlighted,        │
│      │ │                               │  open threads docked under their line                           │
└──────┴─────────────────────────────────┴─────────────────────────────────────────────────────────────────┘
                     comment-mode banner / feedback bar (bottom centre, when on / when drafts exist)
```

- **App bar**: a black (Ink) bar across the top with the wordmark (set in type), the breadcrumb and the keys button
  (`?`). It is the one dark surface of the light theme.
- **Step rail**: compact numbered entries (36 px squares, the step number in mono), the step in view marked, a pencil
  dot on steps with open threads. Step names are not in the rail: they show in a tooltip on hover and focus, and in
  the step line.
- **Step line**: a sticky line at the top of the story sheet names the step in view ("2/5 · Then the command line…")
  and carries previous/next buttons with their keys (`k`/`j`).
- **Context pane**: a head (kind icon, mono address, subtitle, Copy reference, Open in its tab, close), then
  **"Referenced by"** at the top (the places that refer to the open target, before the content), then the target
  (diff, code, spec, design). Open threads on lines in the pane are **docked** under their line inside the diff (a
  card in the row, not a floating popover).

Widths:

- **1280 px and wider**: three columns; the pane takes the rest beside the story (about 45 % at 1440 px), resizable
  (drag its edge; remembered in `localStorage`). The story stays at 64ch; extra width goes to the pane and margins.
- **Below 1280 px**: rail and story; the pane floats fixed over the story's right side (at most 560 px wide, the pop
  shadow).
- **Below 760 px (phone)**: one column. The rail hides (the step line stays); the story sheet goes edge to edge; the
  pane is a **bottom sheet** (68 % of the height, a grab handle, a scrim behind it that closes it on a tap) and is
  **closed on first load** unless the URL names a reference (`?ref=`, a link sent on purpose); Compare and ⋯ hide,
  Comment shrinks to its icon, the comment banner stretches across the bottom.

Opening or switching the pane or the version never reflows the story column.

### D4 The walkthrough renders block by block

The index gives the steps and blocks; each block is rendered on its own (`marked`'s parser on that block's tokens)
inside a wrapper `<section data-cb-target="walk:<step>/<n>">` that the app creates (not the content). The step rail
lists the steps by number (names in tooltips, D3); the step in view is marked as the reader scrolls and named in the
sticky step line; `j`/`k`, the step line's buttons and "Next: <step>" at the end of each step move one step, which
keeps the demo feel. The intro shows under the title together with the bundle's
summary, repo, branch, base and head (short), author and file stats.

A link whose destination is a reference renders as a button-like link (`data-ref`) with an icon for its kind (diff,
code, spec, design, step) and opens the context pane; Ctrl/Cmd-click opens the target in its own tab instead.
External links open in a new tab with `rel="noopener noreferrer"` and an outward-arrow icon. An image (`asset:`)
loads from the version's files route. Hovering a reference for 400 ms shows a preview (up to 12 lines of the diff
or code, the requirement's text, the section's first paragraph).

### D5 Mermaid without Mermaid's links

The format's walkthrough parser gives each diagram's source **without** its `click` lines and the map node → reference.
The web lazy-loads Mermaid (a separate chunk), initializes it once with `securityLevel: 'strict'`, `startOnLoad:
false`, `htmlLabels: false` (also for flowcharts), `maxTextSize: 50000`, removes `%%{ … }%%` directives from the
source (the checks warn about them), renders, and sanitizes the SVG with DOMPurify's SVG profile (Mermaid's own
`<style>` kept; scripts, `foreignObject` and event attributes removed) before inserting it.

Then it finds each linked node in the SVG (flowchart `g.node` whose id is `…flowchart-<id>-<n>`, class diagrams
`g[id*="classId-<id>-"]`, state diagrams `g[id*="state-<id>-"]`) and makes it a link: `role="link"`, `tabindex="0"`,
`aria-label` with its label and target, a pointer cursor, a subtle underline of its label, and the same click and
hover behaviour as a text reference. Every node (linked or not) gets `data-cb-target="walk:<step>/<n>/<id>"` so it can
be commented. Because these ids are Mermaid's internals, Mermaid is pinned and a spec renders the example diagrams and
finds every node. A diagram that fails to render shows Mermaid's error and the source, and still takes comments.

The node that links to the target open in the context pane is highlighted (ring), and vice versa: a back-link chip
pointing at a node scrolls to the diagram and pulses the node.

### D6 Diffs and code

The **Changes** tab: a file tree on the left (folders folded into paths, change kind icon, `+n −m`, a dot for files
with open threads, a filter field), and the files' diffs one after another. Each file has a header (path, old path for
renames, kind, stats, "referenced in N places", "View whole file", "Copy reference"), collapsible; files over 1 000
diff lines or past the twentieth start collapsed and render when opened.

A diff renders from the index's parsed patch, **unified** by default or **split** (toggle, remembered). Long lines wrap
(no horizontal scrolling) with a hanging indent: the continuation starts under the line's own indentation plus two
characters, so a wrapped line never reads as a new one. Each line has old and new numbers in the gutter; a number is a link to that line's reference (`patch:<path>#L12` or `#old-L12`);
Shift-click extends to a range on the same side. Between hunks, "Show N hidden lines" expands context from the files
of the bundle (fetched on demand from the files route). Lines covered by a reference carry a bar in the gutter;
hovering it lists the places ("Step 2 'Then the command line…', ¶1; node 'main'") and a click goes back to the
walkthrough there and pulses it. Syntax colours come from `highlight.js` (core plus a fixed set of languages, chosen by
file extension, lazy-loaded; not for files over 5 000 lines).

**Whole-file view** (`code:` references, "View whole file"): the after-content with line numbers (or before-content
for `old-`), changed lines marked, the referenced range highlighted and scrolled into view.

### D7 The OpenSpec change

The **Spec** tab: a side list (Proposal, Design, Tasks, then each capability) and the document. Headings carry their
slug anchors and a "Copy reference" on hover; a design heading `D3 …` answers to `#d3`. Delta specs show each
requirement as a card with its operation badge (added, modified, removed, renamed), the requirement text and its
scenarios with WHEN/THEN laid out; each card shows its back-links ("explained in step 2", "node 'api'"). Tasks render
as a read-only checklist with their numbers. A bundle without OpenSpec has no Spec tab.

### D8 Safe rendering

- Markdown: `marked` with a renderer that turns raw HTML tokens into text, then DOMPurify with an allowlist of
  Markdown's elements (`p`, headings, lists, `code`, `pre`, `table` parts, `blockquote`, `a`, `img`, `em`, `strong`,
  `del`, `hr`, `br`, `input[type=checkbox][disabled]`), `ALLOWED_URI_REGEXP` that admits only the reference schemes,
  `https:`, `http:` and `mailto:`; image sources only `asset:` (rewritten to the files route after sanitizing).
- Comment bodies and review texts go through the same pipeline (no images).
- Mermaid as in D5. The page's CSP (`add-api` D9) blocks inline script and every outside origin; inline styles are
  allowed because Mermaid writes them.
- Nothing from a bundle is ever put into `innerHTML` without this pipeline; Angular's own sanitizer stays on for
  everything else (`bypassSecurityTrust…` only in the one rendering helper, with a lint rule against it elsewhere).

### D9 Comment mode

**Entering and leaving.** The header's **Comment** button (icon `message-square-plus`, tooltip "Comment (C)") or the
key `c` turns comment mode on; the button shows pressed. `Esc` (when no composer is open), the button again, or
"Done" in the mode's banner turns it off. While on:

- the sheets (story, tab content and context pane, not the app bar, header and tabs) are ruled as **graph paper**: a
  16 px quad grid in faint pencil violet that fades in over 260 ms;
- the content area shows a **pencil comment cursor** (a pencil speech mark with a plus,
  `cursor: url(/comment-cursor.svg) 2 2, crosshair`);
- a pencil pill banner at the bottom centre says "Comment mode: click a part or select text · Esc to leave", the number
  of draft comments, "Review and send" and "Done";
- clicks on links do not navigate (captured before they reach the link); Alt-click still follows a link;
- every target gets `tabindex="0"`, so Tab walks through the targets.

**Targets.** Every element with `data-cb-target` (D4–D7): walkthrough blocks, diagram nodes and the diagram as a whole
(a click on its empty area), diff lines, file headers (a comment on the whole file), whole-file lines, requirements,
scenarios, OpenSpec sections and tasks, and the change itself (the title). Under the pointer, the **innermost** target
gets a 2 px outline and a small label at its top left ("¶ 3 · Then the passkey", "Node 'main'", "Line 12 · src/guard.ts",
"Requirement 'Greet by name'"). Nothing else highlights.

**Picking.**

- A click on a target opens the composer for it.
- In a diff, pressing on a line and dragging over others (or Shift-clicking a second line) picks a range: within one
  file, on the side of the first line (new side for added and context lines, old side for deleted ones); lines of the
  other side inside the drag are shown but not part of the anchor.
- **Selecting text** inside one target opens the composer with that text as the quote when the mouse is released.
  A selection that spans two targets opens nothing and shows a hint "Select within one part". Outside comment mode, a
  selection inside a target shows a small floating **Comment** button beside it, which does the same.
- With the keyboard: Tab to a target, Enter opens the composer; in a diff, ↑/↓ move between lines and Shift+↑/↓ extend
  the range.

**The composer** is a popover anchored to the target (CDK overlay; flips to stay in view; in the context pane it
docks inside the pane). It shows what is commented (the label, the line range, the quote in a quote block), a Markdown
text field with focus, and **Add to feedback** (Ctrl/Cmd+Enter) and **Cancel** (Esc; asks first when text was typed).
A small menu offers **Send now** for a comment that should not wait for the review. The draft is saved to the server at
once (drafts survive a reload). After adding, the composer closes and comment mode stays on.

**Pins.** A target with threads gets a pin: a numbered bubble at the right edge of a block or card, in the gutter of a
diff line, at the top right of a diagram node (an overlay placed on the node's box, kept in place on resize). Drafts
have a dashed pin. A quote is highlighted inside its target (CSS Custom Highlight API; where missing, no highlight).
A click on a pin opens its thread in a popover; in the context pane's diff, open threads are instead **docked** under
their line (a card inside the diff with a 1 px shadow; the line's pin shows or hides it), so the code and the
conversation read together. `n`/`p` go to the next or previous open thread.

**Threads.** The popover (and the Feedback tab's list) shows the author with a person or agent icon, the time, the
body, the replies in order (resolutions and reopenings as small events: "claude@box resolved this in v3: …"), and
actions: Reply, Resolve or Reopen, and for own drafts Edit and Delete. A thread from an earlier version shows its
placement: "moved from line 10 in v1", "changed since v1" with a folded "was:" block holding the snapshot, or, only in
the Feedback list, "outdated" with "Show in v1". Resolved threads hide their pins unless "Show resolved" is on; a
thread resolved by a version shows "answered in v3" with a link to the comparison.

**Sending feedback.** While drafts exist, a bar at the bottom says "N comments in your feedback · Review and send".
The dialog lists the drafts (each jumps to its place), an overall text field, the verdict (**Request changes**,
**Approve**, **Comment only**) and **Send** (Ctrl/Cmd+Enter). Approve also works with no drafts, from the header.
Logging out with drafts asks first.

### D10 Versions

The header's version picker shows "v3 · latest" and lists every version with its time, publisher, the first line of
its note and an "approved" mark. Looking at an older version shows a banner "This is v2. v3 is the latest. Go to v3 ·
What changed". **Compare** opens `/c/:id/compare/:a/:b` with two pickers and these sections:

1. **Notes**: each version's note after a, and the threads it answered with their replies.
2. **Files**: changed files with the diff between the two versions' after-contents, rendered by the diff component;
   unchanged files as a count; "rebased onto …" when the base changed.
3. **Walkthrough**: changed steps, blocks added or removed, changed blocks with a word-level diff (jsdiff); unchanged
   steps folded.
4. **Spec**: changed requirements and documents, the same way.

When the event stream announces a new version of the change on screen, a toast offers "v4 by claude@box · What
changed · Go to v4"; nothing moves by itself.

### D11 Live updates

The list refetches on `bundle-created`, `version-published` and `status-changed`; the change view refetches its
details on those and its threads on `thread-changed` and `review-submitted`. The `EventSource` reconnects by itself;
after a reconnect the page refetches what it shows.

### D12 Keyboard

| Key       | Does                                                                 |
| --------- | -------------------------------------------------------------------- |
| `c`       | comment mode on or off                                               |
| `Esc`     | closes the composer, the popover, the pane, the mode (in that order) |
| `j` / `k` | next / previous step (Walkthrough) or file (Changes)                 |
| `n` / `p` | next / previous open thread                                          |
| `1`–`4`   | the tabs                                                             |
| `v`       | the version picker                                                   |
| `?`       | the list of keys                                                     |

Keys are ignored while a text field has focus. All actions are buttons reachable by Tab; the outline and label of a
target also show on keyboard focus.

### D13 Deleting a change

The header's ⋯ menu holds **Delete change…**. It opens a confirmation dialog that names the change, its number of
versions and open threads, says that this cannot be undone from the web, and has a **Delete** button (danger style)
that is enabled only after the change's id is typed into a field; Esc or Cancel closes it. On success the web goes to
the list and shows a toast; any open view of that change (another tab) shows "This change was deleted" when the
`bundle-deleted` event arrives.

### D14 Look

**`docs/design/DESIGN.md` is binding** and `docs/design/look-and-feel/index.html` is the approved example. In short:
origami's look by reference (Geist and Geist Mono, a grey ground with white sheets, origami's token names in
`styles.css` defined locally, lucide icons), a black app bar, and two marks of changebook's own:

- **Pencil violet only for comments**: comment mode (the graph-paper sheets, the pencil cursor, the target outline and
  label, the banner), pins, drafts, the composer's send button, open-thread counts and dots. Never for navigation,
  status or emphasis.
- **The highlighter** (pale yellow) only for the open reference's chip and its target, and the text selection.

Status chips: draft grey, in review blue, changes requested amber, approved green, merged violet (distinct from the
pencil), closed grey outline, always word and colour. Diff colours from the tokens, readable in high contrast. No dark
mode at first (decided: later), so **every colour is a named token** in `styles.css`; no hex values in components.

## Risks / Trade-offs

- **Mermaid internals** (D5) change between versions → pinned, and the node-finding spec fails loudly on an update.
- **Large diffs** slow rendering → collapsed files, lazy highlighting, no highlighting for huge files; virtual
  scrolling only if a real bundle needs it.
- **Selections across Shadow DOM or SVG text** are not supported → nodes are picked by click, not by selecting text.

## Decided with the owner

1. **Syntax colours** with `highlight.js` (D6).
2. **The web's author is "Owner"**, fixed for now; the login asks only the passphrase (D2, `add-api` D5).
3. **Unified diff** is the default; split is a toggle (D6).
4. **Dark mode later** (D14).
5. **Deleting a change** from the web after a confirmation (D13).
6. **The approved look** (`docs/design/`), everything below "as in the approved example" (D3, D14).
7. **Violet only for comments**; comment mode rules the sheets as graph paper and shows the pencil cursor (D9, D14).
8. **A compact numbered step rail** with the names in tooltips, and a sticky step line with `j`/`k` (D3, D4).
9. **"Referenced by" at the top of the context pane**, before the target (D3).
10. **Open threads docked under their diff line in the pane** (D3, D9).
11. **Long diff lines wrap** with a hanging indent (D6).
12. **The phone is supported the example's way** (replaces the earlier "the phone is not a target"): the pane is a
    bottom sheet with a scrim, closed on first load; below 1280 px the pane floats over the story (D3).
13. **A black app bar** (D3, D14).
