# Proposal: the agent plugin and its skill

## Why

The CLI makes every mechanical step deterministic, but the part that makes a bundle worth reading is written by the
agent: the walkthrough that tells the change like a demo, the diagrams, the references at the right lines, the
answers to feedback. Agents need to be taught that once, in a skill they load whenever they finish a change or get
feedback, and they need the CLI that matches what the skill says, without installing anything by hand.

## What Changes

- A Claude Code plugin **`changebook`** in this repository under **`plugin/`**: `.claude-plugin/plugin.json`,
  `skills/changebook/SKILL.md` with a few reference files, and **`bin/changebook`**, the bundled CLI (`add-cli` D1),
  which Claude Code puts on the agent's `PATH` while the plugin is enabled. The plugin is the one source of the CLI.
- The owner's marketplace (`syncrea`) lists it with a `git-subdir` source pointing
  at the `plugin/` folder of the `syncrea/changebook` GitHub repository; Claude Code fetches only that folder.
- What the skill teaches: when to make a bundle, the two environment variables (`CHANGEBOOK_URL`,
  `CHANGEBOOK_PASSPHRASE`), the flow from `init` to `publish`, writing the progressive walkthrough, choosing and
  writing diagrams, linking with references (found with `changebook refs`), reading `check` findings, the feedback
  loop (`comments --wait`, `address`, `publish` with a note, `reply`/`resolve` for questions), `self-update`, and the
  status when merged.
- A short note in the `orchestrate` skill: an implementing subagent publishes a changebook when its work is ready for
  review, and feedback rounds go through changebook.

## Capabilities

### New Capabilities

- `agent-skill`: the plugin's shape, how it is installed and updated, what the skill must teach and when it triggers.

### Modified Capabilities

None.

## Impact

- New in this repository: `plugin/.claude-plugin/plugin.json`, `plugin/skills/changebook/SKILL.md`,
  `plugin/skills/changebook/references/{walkthrough,references,feedback}.md`, `plugin/bin/changebook` (built by
  `add-cli`).
- In the marketplace repository: one entry in `.claude-plugin/marketplace.json`; two lines in
  `plugins/orchestrate/skills/orchestrate/SKILL.md`.
- Needs the GitHub repository `syncrea/changebook` (made by the owner; this plan does not create it).
- Depends on `add-cli` (commands, output, the bundled file) and `add-bundle-format` (the grammar).
