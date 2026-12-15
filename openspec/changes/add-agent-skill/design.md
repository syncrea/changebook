# Design: the agent plugin and its skill

## Context

The owner's marketplace repository `syncrea` (`.claude-plugin/marketplace.json`) lists plugins with relative sources
today (the owner's other plugins), each a folder with
`.claude-plugin/plugin.json` and one skill whose `SKILL.md` has a front matter `name` and a `description` that says
when to use it, written in plain, direct English.

What Claude Code offers (checked against the current docs, code.claude.com/docs/en/plugin-marketplaces and the
marketplace reference, on 2026-12-14):

- A plugin entry's `source` can be a **`git-subdir`** object, `{ "source": "git-subdir", "url": "<git URL or
owner/repo>", "path": "<subdirectory>", "ref"?, "sha"? }`: "one subdirectory of a git repository, fetched with a
  sparse checkout". So the plugin can live in a subfolder of this repository; no manifest at the repository root is
  needed.
- Files in a plugin's **`bin/`** are on the `PATH` of the Bash tool while the plugin is enabled, after the user's own
  entries (a plugin cannot shadow system commands). That is how the plugin ships the CLI.
- With `version` set in `plugin.json`, installed users stay on that version until it changes; then an update brings
  the new one.

## Goals / Non-Goals

**Goals:** an agent that has the plugin publishes a bundle the owner can read like a demo, with no broken reference,
in one pass; it handles a feedback round without asking how; the CLI it runs is always the one its skill describes;
the skill stays short (`changebook <command> --help` and the format's README carry the details).

**Non-Goals:** repeating the format's specification; teaching git or OpenSpec; use on claude.ai or in Cowork (they do
not install plugins with a top-level `bin/`; the plugin is for Claude Code).

## Decisions

### D1 The plugin lives in this repository, at `plugin/`

```
plugin/
  .claude-plugin/plugin.json     name "changebook", version = packages/cli's version, description, author Syncrea
  bin/changebook                 the bundled CLI (add-cli D1), executable, committed
  skills/changebook/
    SKILL.md
    references/walkthrough.md
    references/references.md
    references/feedback.md
```

Keeping it here means the skill, the CLI and the server change in one commit and are released together. The
marketplace entry in `syncrea`:

```json
{
  "name": "changebook",
  "source": {
    "source": "git-subdir",
    "url": "syncrea/changebook",
    "path": "plugin"
  },
  "description": "Publish changes as changebooks (walkthrough, diagrams, patch, OpenSpec) and work through the owner's feedback"
}
```

No `ref` or `sha`: the entry follows the default branch, and the `version` in `plugin.json` decides when installed
copies update (a release bumps it, `add-cli` D1). `claude plugin validate plugin` must pass (a spec runs it when the
`claude` command is present).

_Alternative_: a manifest at the repository root (the whole repository as the plugin). Not needed since `git-subdir`
exists, and it would make every package folder part of the plugin's checkout.

### D2 One source for the CLI

The CLI the agents run is `plugin/bin/changebook`; the server serves none (`add-cli` D1, `add-api` D3). The CLI checks
the server's API version and points to `changebook self-update`, which updates the plugin through Claude Code. The
skill tells the agent to run it when the CLI says so, and to reload plugins afterwards.

### D3 When it triggers

The description names: finishing a change that the owner should review, "publish a changebook", "bundle", "write up
the change", feedback or comments on a changebook, a changebook URL, and `changebook` commands. It does not trigger
for ordinary commits.

### D4 Setup

The owner sets `CHANGEBOOK_URL` (the server's URL on the owner's LAN) and `CHANGEBOOK_PASSPHRASE` once in the
agents' environment (`~/.claude/settings.json` `env` on each machine); the CLI turns them into a stored token on
first use (`add-cli` D8). The skill says: if either variable is missing, ask the owner to set it (or run
`changebook login` in a terminal); never print, echo, commit or write the passphrase anywhere. The server URL lives in
the skill and the owner's settings only, not in changebook's code.

### D5 The flow it teaches

1. The change is committed on its branch and its checks are green (the patch comes from commits only).
2. `changebook init --openspec <change>` (or without, naming `--base` if the default branch is not the base).
3. Write `summary` in `bundle.json` and `walkthrough.md` (D6), using `changebook refs` for every link.
4. `changebook check` until it has no error; treat `unreferenced-files` and `no-diagram` warnings as prompts to improve,
   not to silence. Open the published version once in the web view to see that every diagram renders (Mermaid syntax
   is checked only there).
5. `changebook publish`; give the owner the printed URL.
6. `changebook comments --wait` for the next sent feedback round (or, under `orchestrate`, the orchestrator's relay);
   D7.
7. After the merge: `changebook status merged`.

### D6 Writing the walkthrough (the core of the skill)

- **Tell it in the order it was built or should be understood**, as a demo: start with the problem and the result the
  owner will see; then "First we …", "Then we needed …, because …", "That broke …, so …". Not file by file, not commit
  by commit.
- **One idea per step**, a short heading that says what happens ("The guard checks the passkey"), 50–250 words,
  each step with at least one reference to the code that does it.
- **Why over what**: the diff says what; the step says why this way, what was rejected, what to look at critically.
- **Diagrams wherever they help**: a flowchart for a flow or the parts and how they connect, a sequence diagram for a
  conversation between parts (client, API, store), a state diagram for a lifecycle, a class diagram for data shapes.
  One diagram per step at most, under about 15 nodes, labels in plain words; link nodes to the code with `click` lines
  (flowchart, class and state diagrams only); no `%%{init}%%` directives. An overview diagram in the intro or the
  first step.
- **References at the exact lines**: `patch:` for what changed, `code:` for unchanged code the reader needs,
  `spec:`/`openspec:` for the requirement or decision a step fulfils, `walk:` to point back to an earlier step. Link
  text names the thing (`[the guard](…)`), not "here".
- **End with how it was verified** (tests, a manual check, a screenshot as a raster `asset:`) and what is left open.

### D7 The feedback loop it teaches

- Feedback arrives as sent rounds (a review with a verdict); drafts the owner has not sent are invisible and not to be
  waited for. Read every thread with `changebook comments` (or `--json`): the place (file and lines, step,
  requirement), the quote, the comment, and the placement.
- For each thread: change the code (and the walkthrough or spec where they are affected), then `changebook address
<thread> "<what was done, with references>"`; publishing resolves it (the owner can reopen). A question that needs
  no change gets `changebook reply` (and `resolve` when it is settled). Never resolve a thread that was neither
  changed nor answered; never skip a thread.
- Commit, `changebook add-patch` (and `add-openspec` if the change's documents changed), update the walkthrough where the
  story changed, `changebook check`, `changebook publish --note "<what changed in this version, in two to five
lines>"`.
- If the verdict was "approve", nothing more to do until the merge.

### D8 Under `orchestrate`

The implementing subagent publishes the bundle at the point where it would otherwise report "ready for review", and
returns the URL; the orchestrator gives the owner the URL; feedback rounds go to the subagent as "work through the
open changebook threads of <id>". The skill says so in a short section, and the `orchestrate` skill gets a two-line
note pointing here: "When the changebook plugin is installed, a subagent whose work is ready for the owner's review
publishes a changebook and returns its URL; the owner's feedback rounds are worked through with it."

## Risks / Trade-offs

- **The skill drifts from the CLI** → they ship in one folder with one version; the skill shows commands, not their
  output, and points to `changebook <command> --help`.
- **A private repository as plugin source** → installing needs git access to `syncrea/changebook` on each machine
  (the owner's machines have it); `claude plugin update` fetches over the same access.

## Decided with the owner

1. **The passphrase for agents** comes from `CHANGEBOOK_PASSPHRASE` with `CHANGEBOOK_URL`; `login` stays possible (D4).
2. **`orchestrate` gets a short note** (D8).
3. **The plugin lives in this repository at `plugin/`**, listed in the marketplace with a `git-subdir` source (D1), and
   ships the CLI (D2).
