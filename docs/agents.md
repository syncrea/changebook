# changebook with your coding agent

changebook reaches an agent in two parts: the **skill** (`plugin/skills/changebook`, an Agent Skill that teaches the
agent the flow) and the **CLI** (`changebook`, which the skill runs). Every agent below gets the skill one way or
another; only Claude Code also gets the CLI from the plugin. Everywhere else the CLI comes from npm:

```bash
npm i -g @syncrea/changebook        # once; needs Node 24
npx -y @syncrea/changebook <command> # or per command, without installing
```

Whatever the agent, the owner runs `changebook serve` in a terminal of their own; the CLI on the same machine finds it
without any setup. For a server elsewhere, set `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` where the agent's commands
see them (or run `changebook login`).

## How an agent waits for a review

The skill picks the first way the agent has (`add-agent-portability` D6):

1. **Woken**: a background `changebook comments --wait 86400` whose end wakes the agent; the agent ends its turn and
   continues by itself when the review is sent.
2. **Foreground**: `changebook comments --wait <seconds>` within the agent's time limit for one command, repeated for
   at most about 30 minutes.
3. **Next turn**: the agent ends its turn with the URL; you say _continue_ once your review is sent, and it starts with
   `changebook comments`.

## Supported agents

"Last checked" is a full round by hand (install, publish the example, a review, the agent answers) with the agent's
version. Claims marked _unverified_ come from the agents' documentation or the research of December 2026, not from
such a round.

| Agent       | Install                                                                                                  | Waiting mode                | Last checked                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------ |
| Claude Code | `/plugin marketplace add syncrea/changebook`, then `/plugin install changebook@changebook`               | 1 (`run_in_background`)     | Manifests pass `claude plugin validate --strict` (2.1.346, 2026-12-15); round: not yet checked by hand |
| Codex CLI   | `codex plugin marketplace add syncrea/changebook`, then install `changebook` in `/plugins`               | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| Copilot CLI | `copilot plugin marketplace add syncrea/changebook`, then `copilot plugin install changebook@changebook` | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| VS Code     | add the marketplace `syncrea/changebook`, then install `changebook` from the Plugins view                | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| Cursor      | `npx skills add syncrea/changebook --skill changebook -a cursor`                                         | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| Antigravity | `agy plugin install https://github.com/syncrea/changebook/plugin` _(unverified)_                         | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| OpenCode    | `npx skills add syncrea/changebook --skill changebook -a opencode`                                       | 2, else 3 _(unverified)_    | not yet checked by hand                                                                                |
| Pi          | `npx skills add syncrea/changebook --skill changebook -a pi`                                             | 1 with `pi-bg-bash`, else 2 | not yet checked by hand                                                                                |

Everything else that reads Agent Skills (Amp, Cline, Goose, Kiro, Windsurf, Gemini CLI and more) **should work** with
`npx skills add syncrea/changebook --skill changebook` and the CLI from npm, until someone confirms it. Cloud agents
(Codex cloud, Copilot coding agent, Cursor background agents) are not supported in version 1: they cannot reach a
server on your machine.

Why `--skill changebook`: `npx skills add syncrea/changebook` also finds the OpenSpec skills this repository keeps
for its own work in `.claude/skills`; without `--skill` it asks which to install. The `changebook` skill itself is
found through `.claude-plugin/marketplace.json` (checked with `skills` 1.5.18 and `--list` on 2026-12-15: without
the marketplace file it is not found). Update a skill installed this way with `npx skills update`.

## Per agent

### Claude Code

- **Install**: in a session, `/plugin marketplace add syncrea/changebook`, then `/plugin install changebook@changebook`;
  or in a shell, `claude plugin marketplace add syncrea/changebook` and `claude plugin install changebook@changebook`.
  Claude Code 2.1.275 or later also takes `/plugin install changebook --marketplace syncrea/changebook` in one step
  (named by `claude plugin validate`'s advice; not tried).
- **Skill**: from the plugin, as `changebook:changebook`.
- **CLI**: the plugin's `bin/changebook` is on the `PATH` while the plugin is enabled.
- **Waiting**: 1, the Bash tool's `run_in_background`; Claude Code continues the session when the wait ends.
- **Update**: `changebook self-update`, then `/reload-plugins`.

### Codex CLI

- **Install**: `codex plugin marketplace add syncrea/changebook` adds the marketplace (Codex reads
  `.claude-plugin/marketplace.json` as a legacy-compatible marketplace); then install `changebook` from `/plugins`
  and start a new session. _Unverified_: that Codex resolves the relative source `./plugin`. Without the plugin:
  `npx skills add syncrea/changebook --skill changebook -a codex`.
- **Skill**: from the plugin's `skills/` (the Agent Plugins manifest `plugin/plugin.json`), or `.agents/skills`.
- **CLI**: from npm (Codex's documentation names no `bin/` on the `PATH`).
- **Waiting**: 2, else 3. _Unverified_: whether a background terminal can wake Codex (the research says it is polled).

### Copilot CLI

- **Install**: `copilot plugin marketplace add syncrea/changebook`, then `copilot plugin install changebook@changebook`
  (or `/plugin install changebook@changebook` in a session). Copilot reads `.claude-plugin/marketplace.json` and
  prefers the Agent Plugins manifest over `.claude-plugin/plugin.json`. The direct form
  `copilot plugin install syncrea/changebook:plugin` exists too, but GitHub's how-to calls direct installs deprecated.
- **Skill**: from the plugin's `skills/`; Copilot also reads `.github/skills`, `.agents/skills`, `.claude/skills`,
  `~/.copilot/skills` and `~/.agents/skills`.
- **CLI**: from npm.
- **Waiting**: 2, else 3 _(unverified)_.

### VS Code (agent mode)

- **Install**: add `syncrea/changebook` as a plugin marketplace (the Agent Customizations editor, or the
  experimental `chat.plugins.marketplaces` setting), then install `changebook` from the Plugins view. _Unverified_:
  that VS Code resolves the relative source `./plugin` of a Claude-format marketplace; "Chat: Install Plugin from
  Source" with the repository URL finds no plugin at the repository's root.
- **Skill**: from the plugin, as in Copilot.
- **CLI**: from npm.
- **Waiting**: 2, else 3 _(unverified)_.

### Cursor

- **Install**: `npx skills add syncrea/changebook --skill changebook -a cursor` (project: `.agents/skills`; with `-g`:
  `~/.cursor/skills`). _Unverified_: installing the Agent Plugins package directly.
- **CLI**: from npm.
- **Waiting**: 2, else 3 _(unverified)_.

### Antigravity

- **Install**: `agy plugin install https://github.com/syncrea/changebook/plugin`. _Unverified_: Antigravity's
  reference names only the repository URL and a local folder; the subfolder URL is the form Google's own codelab uses.
  Otherwise `npx skills add syncrea/changebook --skill changebook -a antigravity` (project: `.agents/skills`; with
  `-g`: `~/.gemini/config/skills`).
- **Skill**: from the plugin (staged under `~/.gemini/config/plugins/changebook/`).
- **CLI**: from npm.
- **Waiting**: 2, else 3 _(unverified)_.

### OpenCode

- **Install**: `npx skills add syncrea/changebook --skill changebook -a opencode` (project: `.agents/skills`; with
  `-g`: `~/.config/opencode/skills`).
- **CLI**: from npm.
- **Waiting**: 2, else 3. _Unverified_: whether a long command that OpenCode moves to the background wakes it.

### Pi

- **Install**: `npx skills add syncrea/changebook --skill changebook -a pi` (project: `.agents/skills`; with `-g`:
  `~/.agents/skills`).
- **CLI**: from npm.
- **Waiting**: 1 with the `pi-bg-bash` extension _(unverified)_, else 2.

## Sources

Checked on 2026-12-15:

- Agent Plugins 1.0 specification: `github.com/agentplugins/agent-plugins-spec` (`spec/1.0.0.md`).
- Claude Code: `code.claude.com/docs/en/plugin-marketplaces`; `claude plugin validate` 2.1.346.
- Codex: `developers.openai.com/codex/plugins/build/`, `learn.chatgpt.com/docs/plugins`.
- Copilot CLI: `docs.github.com/en/copilot/reference/copilot-cli-reference/cli-plugin-reference` and
  `docs.github.com/copilot/how-tos/copilot-cli/customize-copilot/plugins-finding-installing`.
- VS Code: `code.visualstudio.com/docs/agent-customization/agent-plugins`.
- Antigravity: `antigravity.google/docs/plugins`, `codelabs.developers.google.com/cloud-dev-plugin-agy`.
- `npx skills`: `github.com/vercel-labs/skills` (`docs/commands.md`, `docs/agents.md`, `docs/creating-skills.md`).
