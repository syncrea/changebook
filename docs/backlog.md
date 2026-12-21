# Backlog

Ideas and work we want to do, not yet planned. One entry per idea: a heading, why it matters, and what is known so
far. When an entry is taken up, it becomes an OpenSpec change (`openspec/changes/`) or a commit, and leaves this
file. Newest ideas at the end of their section; reorder freely.

## Next

### On phones the composer stays above the keyboard

Tapping a place on a phone opens the composer at the bottom of the page, and the keyboard then covers it: the owner
types blind. `besideTarget` (`shared/comments/overlay-position.ts`) puts it at a fixed 66px from the bottom of the
layout viewport, which the keyboard does not shrink. It should follow the visible part of the page
(`window.visualViewport`), and the place being commented on should stay in view above it. The same goes for every other
field at the bottom: the composer docked in the pane's bottom sheet, a reply in a thread, the review dialog. Check on a
real iPhone and a real Android phone; an emulated phone has no keyboard.

### On phones a swipe scrolls, a tap selects

In comment mode, touching the page to scroll it selects what is under the finger. Only a tap (touch and let go without
moving) should select; a swipe should scroll and leave the selection as it is. From the code, not yet reproduced:
`TargetPicker` treats touch like a mouse, so `pointerover` outlines a target as soon as the finger lands, `pointerdown`
on a diff line starts a range, and nothing listens to `pointercancel`, which the browser sends when it takes the touch
over for scrolling. Mouse and pen keep hover and drag. Selecting a range of lines by touch needs a gesture of its own,
or stays out.

### The skill asks for pictures of anything visual

Pictures are the fastest thing to review, yet the skill mentions a screenshot only as one way to end "How it was
verified". It should ask for them wherever a change has something to see, in any harness and any project:

- **Before the pictures, the agent looks for how the project designs**: a style guide or design system, a design skill,
  a connected design tool (Claude artifacts or a canvas, Figma, …), existing mockups, a component gallery. It uses what
  is there; with nothing there, a plain HTML mockup and a screenshot of it will do.
- **A plan** with UI in it shows the design before anything is built: mockups or screen designs of the new or changed
  screens and components, with their states, next to today's look; also what changes in the style guide.
- **A build, or a changebook written afterwards**, shows real screenshots of the result, before and after where
  something changed, and phone and desktop where both matter.
- The pictures go into the bundle (`asset:`) in the step they belong to, not in a gallery at the end; a link to the live
  design may come along, but never replaces the picture. A change with nothing to see needs none.

Goes into `SKILL.md` (the flow of the plan and of the build) and `references/walkthrough.md` (a section and the model
walkthroughs). Possibly a warning of `check`, like `no-diagram`: files that look like UI are touched and the walkthrough
has no picture. Assets are raster only, 5 MiB each, so a mockup is always a screenshot.

### The walkthrough shows which steps changed since the last version

From version 2 on, the owner wants to review what is new without reading everything again. Steps that are new or changed
stand out; the numbers of unchanged steps are dimmed, in the rail and at the headings (the rail is hidden on phones).
The text itself is never dimmed: a reader may still find something they missed the first time.

`compareVersions` already gives each step a status (`added`, `changed`, `unchanged`, `removed`), matched by slug, but
only as part of the full comparison with every file's diff; this needs a light answer with the steps alone. Decided:
the comparison is with the last version the owner reviewed, not the one before, so nothing hides when an agent publishes
twice between two reviews. To settle:

- A step whose only difference is shifted line numbers in its links should not count as changed.
- A step with the same words whose linked code changed probably should count.

### Comments on table rows and on every kind of diagram

- **Tables**: a comment goes on the whole table only. Every row should be a place of its own, as list items are. Rows
  need their own form in the reference grammar: list items are numbered through a whole OpenSpec document, so counting
  rows among them would move the places of existing comments.
- **Diagrams**: only the nodes of flowcharts, class and state diagrams are places (`LINKABLE_DIAGRAMS`, which mixes
  "can have `click` links" with "can be commented on"). Sequence diagrams come first: each participant and each message.
  Then ER diagrams (entities) and others where Mermaid's SVG allows it; the rest keep the comment on the whole. The
  arrows of flowcharts are not places either.

Both add places to the format's contract, so the format, the server, the web, the CLI and the skill change together, and
comments must find their row or message again in the next version.

## Later

### The orchestrate skill publishes plans

The `orchestrate` skill (in the owner's marketplace repository) still says a subagent publishes a
changebook when its work is ready for review. It should also say: the planning subagent publishes its plan as v1, the
orchestrator relays the review, and one finishing subagent publishes the build (as the changebook skill now does).

### Two CLI wording slips

- `changebook address` prints "1 answers waiting" (plural with one).
- The walkthrough skeleton of `init --plan` still says "one ## step per stage"; a plan has one step per decision.

### The store in SQLite, with file contents shared across versions

Every version keeps its own complete folder, so a change with dozens of versions stores the same unchanged files
dozens of times. A table of file contents keyed by their hash, shared by every version of a change, removes that.
Node's built-in `node:sqlite` (no dependency, still marked experimental in Node 24) would be its home, and would also
answer questions across versions and changes (every thread on a file, sizes per version) without walking folders. It
moves the whole store (version folders, the log and its fold, atomic writes, the deleted folder) and needs a migration
and binary backups. `lean-version-index` keeps the reads of a version's index and of one file's parts in
`apps/api/src/app/bundles/store.ts`, so the move stays inside the API's store. Discussed in that change's plan review.
