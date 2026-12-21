---
name: changebook
description: >-
  Publish a plan or a finished change for the owner's review as a changebook (a walkthrough told like a demo, Mermaid
  diagrams whose boxes link to the code, the patch, the touched files and the OpenSpec change) and work through the
  owner's feedback on it. Use when a plan, proposal, design or OpenSpec change is ready for the owner's review or
  approval before implementing, when a change is ready for the owner's review or you are about to report work as
  ready, when asked to publish, write up or update a changebook or bundle, when feedback, comments or a review on a
  changebook arrive, when given a changebook URL, and whenever running `changebook` commands. Not for ordinary
  commits.
---

# changebook

A changebook lets the owner understand a change from its plan to its merge: a story in steps, diagrams whose boxes
open the code, every sentence linked to the lines and the requirement it talks about. The owner comments on a box, a
line or a sentence and sends the comments as a review; you answer every thread and publish the next version. The
story leads, the diff is the evidence for it.

One change is one bundle. Its first version is usually the **plan**; the **build** continues the same bundle, so the
owner's threads on the plan carry over into the code.

`changebook <command> --help` has every option; this skill says what to do and in which order.

## The CLI

- Run `changebook`. In Claude Code with the changebook plugin it is on the `PATH`; elsewhere it may be installed
  already.
- If it is not found, install it once with `npm i -g @syncrea/changebook` (it needs Node 24), or run every command
  as `npx -y @syncrea/changebook <command>`: wherever this skill says `changebook`, read that.

## Setup

- **On the owner's machine**: the owner runs `changebook serve` in a terminal of their own. The CLI on the same
  machine finds that server and its passphrase by itself; nothing else to set.
- If a command says there is no changebook server (`no changebook server at http://127.0.0.1:4380`), ask the owner
  to start `changebook serve`. Do not start it yourself: it is the owner's long-running process.
- **A server elsewhere** (or you run in a container): the CLI reads `CHANGEBOOK_URL` and `CHANGEBOOK_TOKEN` from the
  environment your commands run in. The owner makes the token for you with `changebook token --name <agent>` and
  sets both once, where your agent passes its environment on. `CHANGEBOOK_PASSPHRASE` instead of the token, or
  `changebook login` in the owner's terminal, work too; the CLI keeps a token of its own after the first call. If
  they are missing or refused (`refused CHANGEBOOK_TOKEN`: revoked), ask the owner. Never print, echo, commit or
  write the token or the passphrase anywhere, and never pass them as an argument.
- If the CLI says to update, run `changebook self-update` (it updates the CLI the way it was installed, or prints
  how), then ask the owner for a new session before going on (in Claude Code: `/reload-plugins`): the skill and the
  CLI change together.

## The flow

A plan written for the owner's approval is published as a changebook: do not restate it in chat beyond a short
summary and the URL. A small fix with nothing to decide may skip the plan and start at the build (`init` without
`--plan`).

**1. Plan (v1).** The plan documents are committed, no code yet: the OpenSpec change, or whatever the project plans
in (a `plan.md`, a design doc). Neither a plan nor OpenSpec is required: without OpenSpec, leave out `--openspec`.

1. **Start the bundle**: `changebook init --plan --openspec <change>`, or `changebook init --plan` without OpenSpec
   (add `--base <ref>` if the change does not start from the default branch). It creates `.changebook/<id>/` at the repository root (kept out of git), with
   `bundle.json` (`phase: plan`), the patch, the OpenSpec documents and a walkthrough skeleton.
2. **Write the summary and the plan walkthrough**: `summary` in `bundle.json` (one paragraph: what will change for
   whom, and why) and `walkthrough.md`: the problem; one step per decision, each with why and what it rejects; what
   will change where, linked to the existing code with `code:`; the planned design in pictures when there is something
   to see ("Pictures" below: made **before** you publish); the open questions at the end, each with options and
   a recommendation; "How it will be verified". Each as its own block, so the owner can comment on each. Rules and a
   model: [references/walkthrough.md](references/walkthrough.md#a-plan-walkthrough). `init` leaves the summary empty
   and puts a `<!-- … -->` reminder at the top of the skeleton on purpose: `check` reports `schema: summary` (an
   error) and `raw-html` (a warning) until you have written the one and deleted the other. Take every reference from
   `changebook refs` (`refs code --file <path> --match <text>` for code the plan does not touch yet), never count
   lines yourself.
3. **Check**: `changebook check` until it shows no error. It copies the files your `code:` references name into the
   bundle (`files/context/`) and checks every Mermaid diagram. Treat warnings as prompts to improve the story:
   `unreferenced-files` (a file the story never mentions), `no-diagram` (a story without a diagram),
   `no-picture` (it looks visual, and nothing shows it),
   `plan-touches-code` (code in a plan: commit it with the build). Do not silence a warning with a meaningless link.
4. **Publish**: `changebook publish`. It prints `published <id> v<n>: <url>`; give the owner that URL (on their
   machine, `changebook open` opens it in their browser, logged in).
5. **Wait for the review** as "Waiting for the review" below says, after giving the owner the URL. **Approve plan**
   means it may be built;
   its overall comment and threads go along as notes. **Request changes** means revise the plan, commit,
   `add-patch` (and `add-openspec <change>`), and publish the next plan version with a note.

**2. Build (v2…).** The implementation committed on the branch, checks green; the patch comes from commits only
(`add-patch` warns about uncommitted work).

1. In the same folder (or after `changebook pull <id>` in another worktree, see "Under orchestrate"):
   `changebook phase build`, `changebook add-patch` (the stored base stays; never pass `--base` again), and
   `changebook add-openspec <change>` when the plan's documents changed.
2. **Turn the walkthrough from what will happen into what happened.** Keep a step per decision and keep its heading,
   so the owner's threads stay at their place; say in the step where the build departed from the plan; turn "How it
   will be verified" into "How it was verified"; settle the answered questions. Replace the plan's mockups with
   screenshots of the real thing.
3. `changebook check`, then `changebook publish --note "<Built as planned, or the deviations; what else changed>"`.

**3. Feedback rounds and merge.** Work through each review as in "Feedback" below and
[references/feedback.md](references/feedback.md), one version per round. After the merge: `changebook status merged`
(or `status closed` when the change is abandoned).

All later commands find the bundle by itself when `.changebook/` holds only one; otherwise add `--bundle <id>`
(`pull` takes the id as its argument: `changebook pull <id>`).

## Writing the walkthrough

The walkthrough is the part only you can write, and what the owner reads. Tell the change like a demo to a
colleague who knows the product but not this change. Full rules, the plan walkthrough, two model walkthroughs (a plan
and a finished change) and the diagram guide are in [references/walkthrough.md](references/walkthrough.md); the reference grammar is in
[references/references.md](references/references.md).

- **Shape**: one `#` title; an intro (before the first `##`) with the problem and what the owner will see, and an
  overview diagram for anything beyond a few files; then one `##` step per idea (in a plan: per decision).
- **Order of the story, not of the files**: "First the greeting takes a name", "Then the command line passes it
  on", "That broke the old callers, so …". Neither file by file nor commit by commit.
- **One idea per step**, a heading that says what happens, 50 to 250 words, at least one reference to the code that
  does it.
- **Why over what**: the diff says what; the step says why this way, what was rejected, and what deserves a
  critical look.
- **Diagrams wherever they help**, at most one per step, under about 15 nodes, plain-word labels, nodes linked to
  the code with `click` lines (flowchart, class and state diagrams). A sequence diagram for a conversation between
  parts, a state diagram for a lifecycle, a flowchart for a flow or for the parts and how they connect. `check`
  parses each with Mermaid (`mermaid-syntax`).
- **Pictures of everything visual**: mockups in a plan, real screenshots in a build (see "Pictures" below).
- **References at the exact lines**: `patch:` for what changed, `code:` for unchanged code the reader needs (in a
  plan: the code it will change; `check` bundles those files),
  `spec:` and `openspec:` for the requirement or decision a step fulfils, `walk:` back to an earlier step. The link
  text names the thing (`[the guard](patch:src/guard.ts#L12-L30)`), never "here".
- **Every list item, table row and sequence message is a place** the owner can comment on (`walk:<step>/2~3`,
  `openspec:design#open-questions~1`, `walk:<step>/2~r3`, `walk:<step>/1~m4`): one point per item or row.
- **A question with a few clear answers** (often in the design's "Open Questions") gets them as `( )` lines nested
  under it, 2 to 6, so the owner picks one with a click; mark at most one `(*)` when you have a reason to prefer it,
  and give the reason in the question. Never to ask approval of the whole change. Details in
  [references/walkthrough.md](references/walkthrough.md#asking-the-owner-to-decide).
- **End with how it was verified** (tests, a manual check, the preview's URL) and what is
  left open; a plan ends with its open questions and "How it will be verified".

The smallest complete build walkthrough (the repository's `examples/hello-bundle`; the same change as a plan is the
model in [references/walkthrough.md](references/walkthrough.md#a-model-plan-walkthrough)):

````markdown
# Greet someone by name

`hello` greeted only the world. Now `--name Ada` greets Ada; without it, nothing changes.

## First the greeting takes a name

[`greet`](patch:src/greet.ts#L1-L2) gets an optional `name` and falls back to `world`, so every caller
that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

## Then the command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
```

[`main`](patch:src/greet.ts#L4-L8) looks for `--name` and hands the next argument on. A missing value
after `--name` gives `undefined`, so `greet` still says "Hello, world" (see
[the decision](openspec:design#d1)).
````

## Pictures

A picture is what the owner reviews fastest and judges best. Whenever a change has something to see (a screen, a
component, a style, an email, a chart, a document, a terminal's output), the changebook shows it, in whatever kind of
project and with whatever tools you have. Ask yourself before writing the walkthrough: **what will look different, and
how do I show it?**

1. **Find out how this project designs**, before you draw anything: a style guide, design tokens or a design system; a
   component gallery; existing mockups; a design skill you have; a design tool you are connected to (a canvas or
   artifacts, Figma, an image tool). Use what is there and keep to its look. With none of it, write a plain HTML page
   in the product's own styles and take a screenshot.
2. **A plan shows the design first**: before you publish it, make mockups of every new or changed screen or component,
   with the states that matter (empty, error, phone), next to a screenshot of how it looks today. Several good designs
   are a question to the owner: show each, and offer them as options. If the style guide or the design system must
   change, show that too.
3. **A build shows the result**: screenshots of the running product, before and after for what changed, at the sizes
   people use. The same for a changebook written afterwards, about work that is already done: it needs them most.
4. **Put each picture in the step it belongs to**: `![what it shows](asset:login-after.png)`, the file under the
   bundle's `assets/`. A link to the live design or a preview may come along; it does not replace the picture.

If you cannot take a screenshot, say so in "How it was verified" and name what the owner should look at. A change with
nothing to see needs no picture. How to make good ones:
[references/walkthrough.md](references/walkthrough.md#pictures).

## Waiting for the review

The owner may review in minutes or in hours. After each publish, wait in the first of these ways your agent has, and
do not end your work without one:

1. **A background command whose end wakes you** (in Claude Code: the Bash tool with `run_in_background`; in Pi: a
   background-command extension such as `pi-bg-bash`). Start `changebook comments --wait 86400` that way, then end
   your turn with the URL and a line that you are waiting for the review. The agent continues the session when the
   command ends; a closed session is not woken.
2. **Otherwise, a foreground wait** within your agent's time limit for one command:
   `changebook comments --wait <seconds>`, a little shorter than that limit (the default is 600). Repeat it while the
   owner is expected soon, at most about 30 minutes in all. A background command that you would have to check on
   yourself does not wake you: it counts as this way, not the first.
3. **Otherwise, end your turn** with the URL and the line "Say _continue_ when you have sent your review." On the
   next turn, start with `changebook comments` before anything else.

When a wait ends:

- A printed review → work through it ("Feedback" below).
- `no feedback yet` (the time is up) → start the same background wait again; after a foreground wait, wait again
  within the 30 minutes, then end your turn as in 3.
- An error (exit 3: unreachable for the whole wait, or the credentials) → report it to the owner. The wait rides out
  short server restarts by itself.

One wait per bundle: do not start a second while one runs. After the last publish of the change (an approve with
nothing left to do), start none.

## Feedback

The owner's comments arrive as **reviews**: a numbered round with a verdict (request changes, approve, comment).
Drafts the owner has not sent are invisible; do not wait for them.

- Read the review and every thread with `changebook comments` (`--json` for the details): first the latest reviews
  with their verdict and overall comment, then each thread: where it sits (file and lines, step and block,
  requirement, list item), the quoted text, the comment, the replies, and whether its place changed since.
- The overall comment counts like a thread: act on what it asks or decides (open questions settled, things to add),
  and say in the next version's note what you did with it.
- A thread that asks for a change: change the code (and the walkthrough or the spec where they are affected), then
  `changebook address <thread> "<what was done, with references to the changed lines>"`. The next publish carries
  the answer and resolves the thread.
- A decision (a thread with `decision:` and the owner's `(x)` pick): carry the choice out, rewrite the question as
  decided and remove its option list, then `changebook address <thread> "<what was done>"`. The pick is fixed once
  sent; a change of mind arrives as a reply in the thread.
- A question that needs no change: `changebook reply <thread> "<answer>"`, or
  `changebook resolve <thread> --reply "<answer>"` when it is settled. No new version for that alone.
- Never skip a thread, and never resolve one that was neither changed nor answered. If you disagree, reply with
  your reasons and leave it open for the owner.
- Then: commit, `changebook add-patch` (and `changebook add-openspec <change>` if the OpenSpec documents changed),
  update the walkthrough where the story changed, `changebook check`, and
  `changebook publish --note "<two to five lines: what changed in this version>"`.
- A verdict "approve" is worked through like any review when it carries an overall comment or open threads. Only an
  approve with neither means nothing more to publish; wait for the merge.

### When to publish a new version

- After a feedback round that changed the plan, the code, the walkthrough or the spec: one version per round, with
  a note.
- When an approved plan is built: `phase build`, then the build version, its note "Built as planned" or the
  deviations.
- When the change grew or was rebased before the owner looked at it: `add-patch`, update the story, publish with a
  note that says so ("rebased on main", "added the export step").
- Not for every commit while you are still working, and not to answer a question (use `reply`).
- A bundle has one holder at a time: the agent that last published or pulled its latest version. It travels between
  agents and worktrees through the server, by `changebook pull <id>`; a planned hand-over (you were told to continue
  bundle `<id>`) is no conflict: pull it in your own worktree first, then continue.
- If `publish` refuses because a later version "was published by" someone else (after this folder's version, or "in
  the meantime") and nobody handed you the bundle, stop and tell the owner (or the orchestrator): two agents are
  working on the same change. Never overwrite your own unpublished work with `changebook pull --force`.

## Under orchestrate

When you are a subagent working under the `orchestrate` skill:

- **Planning subagent**: once the plan is committed, publish it as v1 (`init --plan`, as in "The flow") and put its
  URL at the top of your report, with a short summary; the changebook is the write-up, not the report. Then stop: the
  orchestrator relays the owner's review.
- **Implementing subagent**: continue the plan's bundle, never start a second one. In your own worktree run
  `changebook pull <id>`, build and commit, then `phase build`, `add-patch`, rewrite the walkthrough, `check` and
  publish the build at the point where you would report "ready for review" (checks green). Put its URL at the top of
  your report.
- **Several work packages for one plan**: the package subagents build and commit without publishing; after their
  merges, one finishing subagent pulls the bundle and publishes the build. Publish only when you were told to.
- Without a plan version (a small fix), publish the first version as a build at the point where you would report
  "ready for review".
- If the orchestrator runs a preview of the branch, link the preview's URL in the walkthrough's last step, so the
  owner can read the change and try it side by side.
- The orchestrator relays feedback as "work through the open changebook threads of `<id>`": run
  `changebook comments`, work through every thread as above, publish the next version, and report the new version's
  URL with the note.
- Run `changebook status merged` once the orchestrator says the branch was merged into main (or ask it to).
