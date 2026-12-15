# Proposal: changebook on your own machine, with any coding agent

## Why

Today changebook needs a server the owner deployed (Docker on a LAN server) and an agent that is Claude Code: the CLI
reaches agents only through a Claude Code plugin's `bin/` folder, the skill waits for reviews with Claude Code's
background commands, the setup lives in `~/.claude/settings.json`, and `self-update` runs `claude plugin`.

The first public version is for one person reviewing their own agents' work on their own machine. It has to start with
one command, without Docker, and work with the agents people use: Claude Code, OpenAI Codex, GitHub Copilot (CLI and
VS Code), Cursor, Google Antigravity, OpenCode, Pi and the others that read Agent Skills. The research behind this
change (December 2026, in `design.md`): almost every agent reads Agent Skills (`SKILL.md`), most from `.agents/skills`;
Codex, Copilot, VS Code, Cursor, Antigravity and Kiro install Agent Plugins 1.0 packages, and Copilot and VS Code read
Claude-format plugins and marketplaces too; only Claude Code puts a plugin's `bin/` on the `PATH`, and only Claude Code
(and Pi with an extension) wakes the agent when a background command ends.

## What Changes

- **The CLI on npm** (D1): `@syncrea/changebook` (the unscoped name is taken), the same bundled CLI as the plugin's,
  installed with `npm i -g` or run with `npx`. Node 24, pure JavaScript, no install scripts.
- **`changebook serve`** (D2): the server and the web from the npm package, on `127.0.0.1:4380`, data under
  `$XDG_DATA_HOME/changebook`, a passphrase made on first start and kept in a 0600 file; the CLI on the same machine
  needs no setup at all.
- **A login link for the browser** (D3): `changebook open` opens the web already logged in, through a one-time code the
  CLI asks the server for; the passphrase is never shown or typed on the local setup.
- **Defaults that need no setup** (D4): without `CHANGEBOOK_URL` the CLI uses the local server and its passphrase
  file; the variables still win, for a server elsewhere.
- **One package, every agent's format** (D5): `plugin/` gains an Agent Plugins `plugin.json` beside Claude Code's
  `.claude-plugin/plugin.json`; the repository root gets `.claude-plugin/marketplace.json`, so Claude Code, Copilot CLI,
  VS Code and Codex install from `syncrea/changebook` directly; `npx skills add syncrea/changebook --skill changebook` covers the rest.
- **A skill for every agent** (D6): the CLI is `changebook`, or `npx -y @syncrea/changebook` when it is not on the
  `PATH`; waiting for a review uses a background command where the agent is woken when it ends, otherwise a bounded
  foreground wait, otherwise ending the turn with the URL; setup is "run `changebook serve`".
- **`self-update` per channel** (D7): it updates the way the CLI was installed (Claude Code plugin, npm global, npx) or
  prints how.
- **Supported agents, checked** (D8): `docs/agents.md` with the install line and the verified state per agent; cloud
  agents are out of scope for version 1 (they cannot reach your localhost).

## Capabilities

### New Capabilities

- `local-server`: `changebook serve`, its data folder, its passphrase, `changebook open`.
- `agent-distribution`: the npm package, the plugin formats, the marketplace, the skill installer, the supported
  agents.

### Modified Capabilities

- `agent-skill` (`add-agent-skill`, `add-plan-phase`): the plugin ships the skill and the CLI for several agents;
  setup and waiting without Claude Code's features.
- `cli-server` (`add-cli`): credentials default to the local server; `self-update` per channel.
- `api-auth` (`add-api`): one-time login codes.

## Impact

- `packages/cli`: `serve`, `open`, local defaults, `self-update`; its `package.json` becomes publishable
  (`@syncrea/changebook`, `bin`, `files`, `engines`); a second build output for npm with the API and the web inside.
- `apps/api`: a startable entry the CLI imports (the server as a function, not only `main.ts`); `POST /api/login-codes`
  and the code exchange; the web's login page reads a code.
- `apps/web`: the login page accepts `?code=`.
- `plugin/`: `plugin.json` (Agent Plugins), the skill rewritten for several agents, `self-update` texts.
- Repository root: `.claude-plugin/marketplace.json`; `docs/agents.md`; the README's install section.
- `add-public-release`'s release workflow publishes the npm package with trusted publishing and provenance.
- The owner's npm organization `syncrea` with trusted publishing for this repository.
- No new runtime dependency (the server's dependencies are bundled into the npm package).
