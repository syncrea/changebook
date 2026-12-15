# Tasks

After `add-cli` (which writes `plugin/bin/changebook`) and `add-bundle-format` are merged and the server runs. Group 1
in this repository; group 2 in the owner's marketplace repository once the GitHub
repository `syncrea/changebook` exists.

## 1. The plugin (this repository)

- [ ] 1.1 `plugin/.claude-plugin/plugin.json` (D1; version kept equal to `packages/cli`'s by `add-cli`'s spec).
- [ ] 1.2 `plugin/skills/changebook/SKILL.md`: description (D3), setup (D4), flow (D5), the walkthrough rules in brief
      (D6), the feedback loop (D7), `orchestrate` (D8), `self-update` (D2).
- [ ] 1.3 `references/walkthrough.md` with the example bundle's walkthrough and one larger model walkthrough,
      `references/references.md` (the grammar table, `changebook refs`), `references/feedback.md`.
- [ ] 1.4 `claude plugin validate plugin` passes; a spec runs it when `claude` is on the `PATH`.

## 2. The marketplace and orchestrate (`claude-plugins`)

- [ ] 2.1 The `git-subdir` entry of D1 in `.claude-plugin/marketplace.json`; `claude plugin validate .` passes;
      install it on the owner's machine and check `changebook --version` in a session.
- [ ] 2.2 The two-line note of D8 in `plugins/orchestrate/skills/orchestrate/SKILL.md`.

## 3. Trying it

- [ ] 3.1 Have a fresh agent session publish a bundle of a real small change of one of the owner's products with only
      the plugin; the owner reads it and sends one round of feedback; the agent publishes version 2. Fix the skill
      where the agent stumbled.
