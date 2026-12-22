# Working through feedback

The owner reads a version in the web view, comments on its parts (a diagram box or message, a line of the diff, a
sentence, a list item, a table row, a requirement, the change as a whole), picks among the options you offered, and
sends it all together as a **review** with a verdict: **request changes**, **approve** or **comment** only. Drafts are not visible until they
are sent. On a plan version the web names the verdicts **Approve plan** and **Request changes**; the review applies
to the plan, not to code.

## Getting the review

```bash
changebook comments --wait 86400    # in the background, where its end wakes you: reviews since the last one this folder saw; else waits
changebook comments --wait 600      # in the foreground, shorter than your agent's limit for one command (default 600 s)
changebook comments                 # the latest reviews (verdict, overall comment), then the open threads
changebook comments --state all     # every review, resolved threads too
changebook comments --json          # the same as data, with ids, anchors and snapshots
```

Wait in the first way your agent has (SKILL.md, "Waiting for the review"): a background command whose end wakes you
(in Claude Code: the Bash tool's `run_in_background`; in Pi: a background-command extension), then end your turn;
otherwise a foreground wait, repeated for at most about 30 minutes; otherwise end your turn with the URL, ask the
owner to say when the review is sent, and start the next turn with `changebook comments`. `--wait` ends with "no
feedback yet" when the time is up; that is not an error: wait again. While the server cannot be reached it says so on
stderr and tries again until the time is up. Under `orchestrate`, the orchestrator relays the review instead and you
read it with `changebook comments`.

`changebook comments` starts with the reviews that matter now: those sent since your latest version, and earlier
ones whose threads are listed, each as `review <round> on v<n>: <verdict> by <author> (<n> threads)` followed by the
review's overall comment. It shows them even after `--wait` printed them already.

## The overall comment

A review can carry an overall comment (the owner's final words), with or without threads. Treat it like a thread
without an id: do what it asks, take the decisions it makes (an open question settled, a scope added), and say in the
next version's note what you did with each point. If you disagree with a point, say so in the note or ask the owner;
never let it pass silently.

## Reading a thread

Each thread has an id (for example `c_7k2qm4xd9a`), the place it is about, its reference, the quoted text if the
owner selected some, the comment, and the replies:

```
c_7k2qm4xd9a  open  src/guard.ts:12-13 (moved from 10-11 in v1)
  ref: patch:src/guard.ts#L12-L13
  Owner:
    Why not check the counter here?
```

The place says where it sits in the latest version:

- a file and lines: `src/guard.ts:12-13`, possibly with `(moved from 10-11 in v1)`;
- a walkthrough block: `walkthrough step "The guard checks the passkey", paragraph 2`, or a diagram node:
  `walkthrough step "The guard checks the passkey", diagram 1, node guard` (an entity of an ER diagram: `entity ORDER`);
- a requirement or scenario (`spec auth / Requirement 'Log in with a passkey'`), a design decision
  (`D1 A missing value falls back`), a task, or `the change as a whole`;
- a list item: `design "Open Questions", item 3`, `proposal "What Changes", item 2.1`,
  `walkthrough step "The guard", list 2, item 3`, `spec auth / Requirement 'Log in with a passkey', item 2`,
  `spec auth / Scenario 'Wrong key', step 2`, `task 2.3, item 1` (its reference ends in `~3`, `~2.1`, …);
- a table row, by its number and first cell: `design "Context", row 5 ("gantt")`,
  `walkthrough step "What the server refuses", table 2, row 3 ("Counter went down")` (`~r5`, `~r3`);
- a part of a sequence diagram: `walkthrough step "The browser signs", diagram 1, participant API`, or
  `…, diagram 1, message 4 (login page → API: signature)` (`~m4`); a note likewise, by its number and words (`~n1`);
- `(changed since vN)` (the lines or the sentence changed after the comment; the snapshot below the comment shows
  what the owner saw) or `(outdated since vN)` (the target is gone). A row or message is outdated when it was
  deleted, or rewritten so far that nothing matches: its comment never slides to a neighbour. If you rewrote it, answer with where the point is now.

Read the snapshot of a `changed` or `outdated` thread: it is what the comment was about. Read the whole review
before changing anything; comments often belong together.

## A decision

A thread on a question you gave options for (see
[walkthrough.md](walkthrough.md#asking-the-owner-to-decide)) carries the owner's pick, and maybe a note:

```
c_7k2qm4xd9a  open  design "Open Questions", item 1
  ref: openspec:design#open-questions~1
  decision: Should publish refuse a bundle without a walkthrough?
    ( ) Yes, refuse it
    (x) No, warn only   <- picked (recommended)
  Owner:
    Warnings are enough while agents learn the format.
```

The question is the item's plain text (no Markdown). `(x)` is the pick; `(*)` marks the option you recommended
when the owner picked another. A pick without a note reads `Owner: (no note)`. With `--json` the thread
has `decision: { question, options: [{ id, label, recommended, chosen }], chosen, recommended }` besides its
`choice` and `anchor.options`.

Treat it as a change request, decided:

1. Carry the choice out: the code, the walkthrough, the spec.
2. Rewrite the item as decided and remove its option list: `- Decided: warn only.`
3. `changebook address c_7k2qm4xd9a "Done: publish warns ([the check](patch:src/publish.ts#L20-L26)); the question
now reads as decided."`

The pick is fixed once sent. If the owner changes their mind, it arrives as a reply in the thread: act on the
latest word. If you think the pick is wrong, reply with your reasons before carrying it out, as for any thread.

## Answering every thread

| The thread                                    | What to do                                                                          |
| --------------------------------------------- | ----------------------------------------------------------------------------------- |
| asks for a change you agree with              | change the code (and the story, the spec), then `changebook address <id> "<reply>"` |
| is a decision (a pick of your options)        | carry it out, rewrite the item as decided without its options, then `address`       |
| asks a question the code already answers      | `changebook resolve <id> --reply "<answer, with references>"`                       |
| asks a question that is not settled yet       | `changebook reply <id> "<answer or question back>"`, leave it open                  |
| asks for something you think is wrong         | `changebook reply <id> "<your reasons>"`, leave it open for the owner               |
| is outdated because a later change removed it | `changebook resolve <id> --reply "<what happened to it>"`                           |
| is a remark that needs nothing (a "nice")     | leave it, or a short `reply`; do not resolve the owner's remarks without a word     |

- **`address`** stores the answer in `bundle.json` and says how many answers are waiting; it goes out with the next
  `publish`, which resolves the thread in that version (the owner can reopen it). Use it for every thread the next
  version answers.
- **`reply`, `resolve`, `reopen`** act on the server at once, without a new version; `resolve` and `reopen` take an
  optional `--reply "<text>"` that is added first.
- Replies link the changed lines, like the walkthrough does:
  `changebook address c_7k2qm4xd9a "Done: an empty name falls back too ([the fallback](patch:src/greet.ts#L2))."`
  Take the references from `changebook refs` after `add-patch`, so they point into the new version. For a long
  reply, write it to a file and use `--reply-file`.
- Never skip a thread. Never resolve a thread that was neither changed nor answered.

## Publishing the next version

```bash
git commit …                                   # the fixes, checks green
changebook add-patch                           # picks up the new commits
changebook add-openspec <change>               # only if the OpenSpec documents changed
# update walkthrough.md where the story changed (a step that is now wrong, a new step)
changebook address <id> "…"                    # for each thread this version answers
changebook check
changebook publish --note "Moved the counter check into the guard and allowed a counter of 0, as asked.
The walkthrough's guard step says why."
```

- The note says in two to five lines what changed in this version, for someone who read the last one. From
  version 2 on it is required.
- The walkthrough stays the story of the whole change, not of the review: fix the steps that changed, do not add a
  "changes after review" step. The note and the replies carry the history; the web shows the versions side by side.
- If the base moved (rebased onto main), say so in the note.
- A plan revised after review stays a plan: commit the documents, `add-patch` and `add-openspec <change>`, publish
  the next plan version.

## Verdicts

On a plan version:

- **Request changes**: revise the plan (the OpenSpec documents and the walkthrough), work through every thread, and
  publish the next plan version.
- **Approve plan**: it may be built. Its overall comment and threads go along as notes: carry them out in the build
  (decisions picked, wishes added), and answer them with `address` so the build version resolves them. Then build,
  `changebook phase build`, `add-patch` (and `add-openspec <change>` if the documents changed), turn the
  walkthrough into what happened, and publish the build with a note ("Built as planned; …" or the deviations).
  `publish` reminds you when the plan was approved and the folder still says `phase: plan`.
- **Comment**: answer every thread; publish a new plan version only if the plan changed.

On a build version:

- **request changes**: work through every thread and publish the next version.
- **comment**: answer every thread; publish a new version only if something changed.
- **approve**: work through the overall comment and every open thread like any review; publish a new version if
  that changed something. Only an approve with no overall comment and no open thread means nothing to publish. After
  the merge, `changebook status merged`.

## Handing a bundle over

A bundle has one holder at a time, the agent that last published or pulled its latest version. `.changebook/` is
kept out of git, so a bundle moves between agents and worktrees only through the server:

```bash
changebook pull <id>        # in your own worktree, before you continue a bundle someone else published
```

- A planned hand-over is no conflict: the planning agent published v1 and stopped; you were told to build it, so you
  pull it, build, `phase build`, `add-patch` and publish v2. A fresh worktree has no folder to lose.
- `publish` refuses when the server has a version after this folder's (or the folder never synced and the id
  exists): "v3 of `<id>` was published by … after this folder's v2". If you were not handed the bundle, someone else
  is working on the same change: stop and tell the owner or the orchestrator. Never `pull --force` over your own
  unpublished work.

## One version, one round

Publish once per round, after every thread of the review is handled, not once per thread. A version that answers
half a review makes the owner read twice.
