# Design: review a change from its plan onwards

## Context

How it works today (main at `5d4bb26`), as far as this change touches it:

- **`bundle.json`** (`packages/format/src/schema/bundle.ts`) is strict, `format: 1` only (`FORMATS = [1]`). Its
  `status` is what the publisher asks for: `draft` or `in-review`. Nothing says whether a version is a plan.
- **The server's status** (`packages/format/src/contract/common.ts` `bundleStatusSchema`, folded in
  `apps/api/src/app/bundles/fold.ts`) is one of `draft`, `in-review`, `changes-requested`, `approved`, `merged`,
  `closed`: a publish sets the requested status, a review sets `changes-requested` or `approved` (and
  `approvedVersion`), `PATCH /api/bundles/:id` sets `draft`, `in-review`, `merged` or `closed`. The web names them in
  `apps/web/src/app/shared/status.ts`; the verdicts are "Request changes", "Approve" ("This version is good to merge")
  and "Comment only" (`shared/comments/review-dialog.component.ts`), the header's button "Approve"/"Approved"
  (`features/change/change-header.component.ts`), the version picker's tags "Changes requested"/"Approved"
  (`features/change/change-view.ts`).
- **Files in a bundle**: `files/before/<path>` and `files/after/<path>` only for touched files
  (`checks/files.ts` reports any other path under `files/` as `unexpected-file`); `add-patch`
  (`packages/cli/src/commands/add-patch.ts`) writes them from git, over 2 MiB as `omitted: too-large`.
- **`code:` references** (`index/resolve.ts` `resolveCode`) resolve only for a touched file ("… is not a touched
  file"), into `files/after` (or `files/before` with `old-`). The web's code pane (`shared/diff/code-pane.component.ts`)
  looks the file up in the patch and otherwise says "This file is not part of this version's changes."
- **Placing threads** (`anchors/anchor.ts` `placeAnchor`, chained version by version in
  `apps/api/src/app/comments/placement.ts`): lines follow their file (renames too) by the snapshot's text nearest to
  the old place; a walkthrough block is `same` if its reference still has the snapshot's text, `moved` to a block
  with equal text (same step first, then any step), `changed` if the same step slug and block number still resolve,
  else `outdated`; a diagram node follows its id within a step of the same slug; a step whose slug is gone is
  `moved` only to a step with exactly equal text; OpenSpec sections, requirements and tasks follow their slug;
  list items follow their parent, then equal text, then word similarity ≥ 0.6 (`ITEM_SIMILARITY`, jsdiff
  `diffWords`). None of this looks at the patch for walkthrough and OpenSpec targets, so a growing patch does not
  disturb them.
- **Mermaid** (`walkthrough/mermaid.ts`) is scanned line by line for `click` lines, node ids and reserved ids; full
  syntax is left to the web (`add-bundle-format` D9, "Decided with the owner" 3: "a check in the CLI would need
  Mermaid with a DOM, jsdom, for little gain").
- **Publishing** (`packages/cli/src/commands/publish.ts`) asks the server for the latest version and publishes
  latest + 1. The server refuses only a version that is not exactly latest + 1 (409 `version-conflict`), so the
  message "version N was published by … in the meantime" appears only in a race between that question and the
  upload. A folder pulled at v1 that publishes after someone else published v2 silently becomes v3 and drops v2's
  work. `.state.json` already records the version the folder last published or pulled, but nothing reads it.
- **Base**: `init` takes the merge base with the default branch (or `--base`) and stores it; `add-patch` keeps the
  stored base. So a bundle started on a plan commit keeps its base when the code is added later, and the patch grows
  from the plan documents to the whole change.

What I measured for Mermaid (scratch build with the repository's esbuild and `mermaid@12.2.0`, the web's pin):
`mermaid.parse()` runs in Node 24 without a DOM once `dompurify` is replaced by a stub (`addHook`, `sanitize`
identity): flowchart, sequence, state, class, ER and Gantt diagrams parse, and broken ones fail with "Parse error on
line N" (a reserved id like `end[x]` too). Without the stub, flowcharts, state and class diagrams fail with
`DOMPurify.addHook is not a function`; sequence diagrams parse. Bundled and minified it is **5.3 MB** (1.5 MB
gzipped; 11.8 MB unminified), against today's 1.06 MB `plugin/bin/changebook`; eight diagrams took 49 ms, the
process about 100 MB of memory.

## Goals / Non-Goals

**Goals:** one bundle from plan to merge, with the plan as its first version; a plan can point at the existing code
it will change, and the owner can open and comment on that code; the web and the verdicts say whether the owner is
approving a plan or a change; threads on the plan survive into the build where their place still exists; `check`
catches broken diagrams before the owner does; an agent can hand a bundle to another agent without a false alarm and
without silent overwrites.

**Non-Goals:** a plan without any commit (the plan documents are committed, as the project's rule for patches says);
several bundles per change; a phase the server sets by itself; reviews on single decisions (the quick decisions of
`add-list-items-and-quick-decisions` already cover them); checking Mermaid on the server; archiving the open
OpenSpec changes.

## Decisions

### D1 Bundle format 2: a phase and context files

```jsonc
{
  "format": 2,
  "phase": "plan", // "plan" | "build": what this version is; required in format 2
  // … every field of format 1, unchanged
}
```

```
<bundle>/
  files/context/<path>   a file the story refers to (`code:`) that the patch does not touch, as it is at head (D4)
```

Readers read formats 1 and 2 (`FORMATS = [1, 2]`); writers write 2 (`FORMAT = 2`). A format 1 bundle reads as
`phase: build` without context files, so every published version keeps its meaning and the existing examples stay
format 1 as fixtures of that. The server announces `formats: [1, 2]` in `GET /api/meta`; the CLI already refuses to
publish a format the server does not read ("update the server"), before uploading.

_What this rejects_: staying at format 1 with two optional additions. A strict format 1 reader (every server deployed
today) would then answer a schema error about an unknown field `phase` and an `unexpected-file` per context file,
instead of the clear "update the server" the format number gives. The cost of the bump is small: the schema, the
constants, and the specs that assert `format: 1` for new bundles. Decided with the owner (below, 5).

### D2 The phase belongs to each version; the server shows the latest

`phase` is a fact about a version (this version is a plan, that one a build), so it lives in `bundle.json` and is
immutable with the version. The server adds `phase` to each `versionInfo` and to the change's summary (the latest
version's phase). The status keeps its six values and its rules: a review on a plan sets `approved` or
`changes-requested` as today, a later publish sets `in-review`, `merged` and `closed` end the change. "plan → build
→ merged/closed" is therefore the latest version's phase together with the status; no status value is added.

The web reads both: the change is "Plan" while its latest version is a plan, "Change" after; the status chip says
"Plan approved" for `approved` with a plan as the latest version (and "Plan · changes requested" for
`changes-requested`); the version picker tags plan versions "Plan", and an approved one "Plan approved". The verdicts
on a plan version read **Approve plan** ("The agent may build it; comments go along as notes."), **Request changes**
("The agent revises the plan and publishes the next version.") and **Comment only**; the header's button reads
"Approve plan"/"Plan approved". On a build version they stay as they are. The list shows a "Plan" chip beside the
status, and its status filter keeps its values.

_What this rejects_: a seventh and eighth status (`plan-review`, `plan-approved`): the status is the review's state,
the phase is what is reviewed, and multiplying them gives "plan, changes requested" two names. A phase kept only on
the server (`PATCH`): a version would not say what it was, and compare and history would lose it.

### D3 The phase moves by an explicit command

- `changebook init --plan` writes `phase: plan`; without it `init` writes `phase: build` (a small fix may go straight
  to a build, and today's behaviour stays).
- `changebook phase <plan|build>` sets `phase` in the folder's `bundle.json` and prints it; the next publish carries
  it (its note says so: "Built as planned; …"). Going back from `build` to `plan` is allowed (a plan rethought
  midway); the server only shows what the latest version says.
- Hints, never changes: when `phase` is `plan` and the patch touches files outside `openspec/`, `check` warns
  `plan-touches-code` (with the paths), and `publish` prints "the plan was approved in vN: `changebook phase build`
  before publishing the build" when the server's `approvedVersion` is a plan version.
- `changebook status` keeps setting the server status only (`draft`, `in-review`, `merged`, `closed`).

_What this rejects_: a phase switched implicitly by `add-patch` once code appears (a plan may well touch docs or a
script, and a silent switch would mislabel the owner's verdict); `status plan` / `status build` on the server (D2:
the phase is the version's, not the change's). Decided with the owner (below, 2); `init` keeps `build` as its
default and the skill passes `--plan` (below, 3).

### D4 Files the story refers to are bundled at head under `files/context/`

A `code:` reference to a path the patch does not touch resolves to `files/context/<path>`. Both sides resolve to it
(`code:src/a.ts#L10` and `code:src/a.ts#old-L10` name the same line): an untouched file is the same at base and head.
The CLI copies it from the bundle's **head** (`git show <head>:<path>`), the commit the patch ends at, which is what
`code:` without `old-` means for touched files too; for a plan, base and head differ only in the plan documents, so
the file is the same at both.

| Rule                                                                  | Finding                         |
| --------------------------------------------------------------------- | ------------------------------- |
| a context file whose path is a touched file of the patch              | error `context-touched`         |
| a context file no `code:` reference names                             | warning `unused-context`        |
| a file over 2 MiB (`fileBytes`) or binary                             | not copied; its reference fails |
| more than 200 context files (`LIMITS.contextFiles`, new)              | error `too-many-files`          |
| everything else under `files/` that belongs to no touched/context one | error `unexpected-file` (today) |

The index (`index/build.ts` `collectContents`) reads the context files into `contents` under their bundle path, adds
a target `code:<path>` (kind `file`, label "src/a.ts (unchanged)") per context file, and `resolveCode` falls back to
them. `INDEX_VERSION` becomes 3, so the server rebuilds stored indexes. Context files take part in the unpacked and
entry limits like any file.

_What this rejects_: bundling at base (a build's untouched file is the same at both, but a plan's reader expects the
code it will build on, which is head); putting context files into `files/after/` with a fake `change: "unchanged"`
entry in `files` (the file list mirrors the patch and is checked against it; mixing would weaken that check); a list
of context files in `bundle.json` (the folder is the truth; the references say which files, and the checks hold them
to each other).

### D5 The CLI collects context files from the references

`lib/context-files.ts` (new) reads the walkthrough and the OpenSpec documents through the format's index, takes every
`code:` reference that fails with "is not a touched file", and writes those files from git at head into
`files/context/`, removing the ones no longer named. `check` and `publish` run it first and print one line
(`context: 3 files (src/guard.ts, …)`); `add-patch` runs it too, so a file that became touched leaves `context/`. A
path that does not exist at head stays unresolved with the reason "src/x.ts is not in the repository at <head>; a
file the plan will create has no lines yet: describe it in words or in the OpenSpec change".

To find the lines, `changebook refs code --file <path> [--match <text>]` lists any file at head line by line
(`code:src/guard.ts#L12  export const guard = …`), touched or not, with `--match` keeping the lines that contain the
text. So the rule "take every reference from `changebook refs`, never count lines yourself" holds for a plan too.

_What this rejects_: a manual `changebook add-context <path>` (one more step to forget, and the references already
say which files); bundling every file of the repository or of a folder (size, and the owner reads what the story
points at).

### D6 The web opens a context file whole and takes comments on it

The code pane resolves a context file when the patch does not hold the path: the whole-file view
(`shared/diff/whole-file.component.ts`) without change marks, the referenced range highlighted, back-links and docked
threads as for touched files, line numbers that pick `code:` ranges, file facts "Unchanged · shown because the story
refers to it". The Changes tab's file tree lists context files in a group "Referenced, unchanged" under the touched
files; a click opens the whole file. Comment mode works on its lines: the anchor's target is `code:<path>#L…`, its
snapshot the lines' text.

_What this rejects_: a separate "Context" tab (the code is reached from the story, as references are today; a tree
group is enough to find it again).

### D7 Threads carry over from plan to build

What already survives and stays as it is: threads on OpenSpec sections, decisions, requirements, scenarios, tasks and
their list items (slugs and text, not the patch); threads on lines of the plan documents in the diff (the base is
kept, so `openspec/changes/<name>/design.md` stays in the patch; lines follow their text); threads on the whole
change. What is lost today, and what changes in `anchors/anchor.ts`:

1. **A step whose heading was reworded** ("The CLI will collect context files" → "The CLI collects context files")
   has a new slug, so its blocks are `outdated`. New: when the slug is gone, the step is mapped to the step of the
   later version whose heading has the highest word similarity, if at least `ITEM_SIMILARITY` (0.6), else to the step
   that holds the most blocks with equal text; nodes and blocks are then looked for in the mapped step.
2. **A block rewritten in tense** keeps its number only by chance. New order in the (mapped) step: equal text
   (`same`/`moved`), then the most similar block of the same kind (≥ 0.6, `changed`), then the same number
   (`changed`), then equal text in any step (`moved`), else `outdated`, the same ladder list items climb today.
3. **Lines of a context file** (D4) are placed like lines of a touched file, reading `files/context/<path>` in the
   earlier version; in a later version where the file is touched they are looked for in its after-content (the
   snapshot's lines nearest to the old place, else `changed` if the line numbers still exist, else `outdated`).

The API's placer (`apps/api/src/app/comments/placement.ts`) needs no change: it chains `placeAnchor` version by
version and keeps "once changed, stays changed". The skill adds the cheap half: keep a decision's step heading from
the plan into the build ("The phase lives in bundle.json", not "We will put the phase in bundle.json"), so most
threads stay `same` or `changed` at their place.

_What this rejects_: an explicit id per block (`<!-- id: d2 -->`; raw HTML is not allowed in the walkthrough, and
agents would forget it); carrying threads only through OpenSpec targets (the owner comments on the story most).

### D8 Mermaid syntax in `check`, with Mermaid's own parser loaded on demand

The format gets `checkDiagrams(index, parse)` in a new `src/checks/diagrams.ts`: for every diagram it removes the
`click` lines (as the web does before rendering), calls the injected
`parse(source) => Promise<{ ok: true } | { ok: false; message: string; line?: number }>`, and answers an error
`mermaid-syntax` at the walkthrough line of the diagram's line `line` (the message's first line). The format stays
free of Mermaid and browser-safe; `checkBundle` stays synchronous.

The CLI provides `parse` from a second file, `plugin/bin/changebook-mermaid.mjs`: `packages/cli/src/mermaid/parse.ts`
bundled by `scripts/bundle.mjs` with `mermaid` (the version the web pins, 12.2.0, listed in `packages/cli`'s
devDependencies at exactly that version) and `dompurify` aliased to a stub, minified, and imported with
`await import(new URL('./changebook-mermaid.mjs', import.meta.url))` only by `check`, `publish` and `pack`. Every other
command starts as fast as today. If the file is missing (running from source without a build), `check` warns
`mermaid-unchecked` instead. The build spec compares both committed files with a fresh build. The file changes only
when Mermaid is bumped, so the repository grows by its 5.3 MB once per Mermaid upgrade, not per CLI change.

This reverses `add-bundle-format`'s "Decided with the owner" 3 and adds a new use of a dependency; the owner approved
both in the review of this plan (below, 1).

_What this rejects_: jsdom plus Mermaid in the CLI (larger, slower, and unnecessary: the parser needs no DOM once
DOMPurify is stubbed); checking on the server only (the agent would learn about a broken diagram only on publish, and
the server image grows instead); the `@mermaid-js/parser` package alone (it covers pie, packet, gitGraph and a few
others, not flowcharts, sequence, state or class diagrams).

### D9 One holder of a bundle at a time; a hand-over is a pull

`.changebook/` is kept out of git, so a bundle does not travel with a branch or a worktree; it travels through the
server. The rule is **one holder at a time**: the agent that publishes is the one that last pulled or published the
latest version.

- `publish` compares the server's latest version with the folder's `.state.json` `version` (recorded by `publish`
  and `pull` today, read by nothing). If the server is ahead, or the folder never synced but the id exists on the
  server, it refuses (exit 1) with "v3 of <id> was published by <publisher> after this folder's v2: `changebook pull
<id>` (your unpublished work is kept in …) or stop and ask". The race case keeps today's 409 message.
- A **planned hand-over** is therefore no conflict: the planning agent publishes v1 and stops; the implementing agent
  runs `changebook pull <id>` in its own worktree (a fresh worktree has no folder to overwrite), commits, runs
  `changebook phase build` and `add-patch` (the stored base stays; never pass `--base` again), rewrites the
  walkthrough, and publishes v2.
- The skill's rule becomes: if `publish` says another version came first and nobody handed you the bundle, stop and
  tell the owner or the orchestrator; never `pull --force` over your own unpublished work.

_What this rejects_: moving `.changebook/` into git (it would end up in the product's history); a lock on the server
(more state for a one-owner tool, and an agent that dies holds it).

### D10 The skill: plan first, by default

- **Description** (it alone decides when the skill loads): "Publish a plan or a finished change for the owner's
  review as a changebook, and work through the owner's feedback. Use when a plan, proposal, design or OpenSpec change
  is ready for the owner's review or approval (before implementing), when a change is ready for review, when asked to
  publish … ". Trigger words: plan, proposal, design, OpenSpec change, before implementing, for approval.
- **The flow** in three phases of one bundle: (1) **Plan (v1)**: the plan documents committed, no code;
  `changebook init --plan --openspec <change>`; the walkthrough tells the plan (the problem, one step per decision,
  what will change where linked to the existing code with `code:`, the open questions with a recommendation each,
  "How it will be verified"); `check`, `publish`, wait for the review. "Approve plan" means it may be built; "Request
  changes" means revise the plan and publish the next plan version. (2) **Build (v2…)**: commits added to the same
  bundle (`changebook phase build`, `add-patch`, `add-openspec` when the plan's documents changed); the walkthrough
  turns from what will happen into what happened, keeps a step per decision with its heading, and says where the
  build departed from the plan; the version note says "Built as planned" or names the deviations. (3) **Feedback
  rounds and merge**, as today.
- **Chat**: an agent that writes a plan for approval publishes it as a changebook and does not restate it in chat
  beyond a short summary and the URL.
- **Under orchestrate**: the planning subagent publishes v1 when its plan is committed and reports the URL; the
  orchestrator relays the review; the implementing subagent continues the same bundle (D9: `changebook pull <id>` in
  its worktree). With several work packages, one finishing subagent pulls and publishes the build after the packages are merged (below, 4).
- **`references/walkthrough.md`** gets "A plan walkthrough": one step per decision, each with a "What this rejects:"
  line; what will change where, linked with `code:`; open questions at the end as list items with `( )` options and at
  most one `(*)`, the reason in the question; "How it will be verified" instead of "How it was verified"; and a model
  plan walkthrough (the hello example's plan, D11).
- **`references/references.md`**: `code:` for unchanged files, `refs code --file … --match …`, the new check codes.
- **`references/feedback.md`**: the verdicts on a plan, `phase build`, the hand-over.

The `orchestrate` skill lives in the owner's marketplace, not in this repository; its note on changebook ("a subagent
whose work is ready for review publishes a changebook") should also say "and a planning subagent publishes its plan".
That edit is outside this change.

### D11 The example: the hello change as plan and build

`scripts/make-example.mjs` makes two more bundles from the same throwaway repository: commit `hello` (base), commit
`plan: add-name` (the OpenSpec change only), commit `greet by name` (the code).

- `examples/hello-plan/` (v1, format 2, `phase: plan`): the patch holds only `openspec/changes/add-name/…`; the
  walkthrough is a plan ("Greet someone by name: the plan", a step per decision, `code:src/greet.ts#L1` into
  `files/context/src/greet.ts`, one open question with two options, "How it will be verified").
- `examples/hello-plan-v2/` (v2, `phase: build`, a version note): the patch holds the plan documents and
  `src/greet.ts`; the walkthrough tells what happened with the same step headings; no context files (the file is
  touched now).

Specs in `packages/format` check both (no error), and place a v1 thread on a plan block, on the open question and on
`code:src/greet.ts#L1` into v2 (`changed` at the rewritten block, `changed` at the decided item, `moved`/`changed` into
the after-content). The existing `examples/hello-bundle{,-v2}` stay format 1.

## Risks / Trade-offs

- **The CLI grows** by a 5.3 MB file → loaded only by `check`, `publish` and `pack`; rebuilt only on a Mermaid
  upgrade; approved by the owner (below, 1).
- **Mermaid in the CLI and in the web must agree** → the CLI's devDependency is pinned to the web's version, and a
  spec fails when the two differ.
- **The stubbed DOMPurify** could hide a parse path that really needs it → the stub is only used to parse, never to
  render; a spec parses every diagram type the skill recommends (flowchart, sequence, state, class) and a broken one
  of each.
- **Similarity can map a thread to the wrong step or block** → it applies only when the exact place is gone, the
  threshold is the one list items use, and such a thread shows as "changed since vN" with its snapshot, so the owner
  sees what it was about.
- **`check` writes `files/context/`** although checking sounds read-only → the files come from git and are the
  references' consequence; `check` prints what it copied. The alternative, a separate command, is easy to forget.
- **The publish guard (D9) refuses a folder that used to publish fine** (an agent that started a fresh `init` for an
  id that exists on the server) → the message says to `pull`; that case was a silent overwrite before.
- **Format 2 needs the server first** → the CLI refuses with "update the server" before uploading; the owner deploys
  the server with the release, as for every API change.

## Decided with the owner

Decided in the review of the plan's first version; each as recommended.

1. **Mermaid syntax** is checked by `check` with Mermaid's own parser, in a second, lazily loaded CLI file (D8). This
   replaces `add-bundle-format`'s "Decided with the owner" 3.
2. **Plan to build** moves explicitly with `changebook phase build`, with hints from `check` and `publish` (D3).
3. **`init`** keeps `build` as its default; the skill passes `--plan` (D3, D10).
4. **Several work packages** build one plan without publishing; one finishing subagent pulls the bundle and publishes
   the build after the merges (D10, tasks).
5. **The format** goes to 2; readers read 1 and 2 (D1).

## Open Questions

None left.
