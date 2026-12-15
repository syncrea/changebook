# Design: changebook on your own machine, with any coding agent

## Context

**changebook today**

- **The CLI** is bundled by `packages/cli/scripts/bundle.mjs` into `plugin/bin/changebook` and
  `plugin/bin/changebook-mermaid.mjs` (Node 24, every dependency inlined, committed). `packages/cli/package.json` is
  private.
- **Credentials** (`packages/cli/src/lib/credentials.ts`, `client.ts`): `CHANGEBOOK_URL` (or `--server`) names the
  server. `CHANGEBOOK_PASSPHRASE` is exchanged for a token kept in `$XDG_CONFIG_HOME/changebook/credentials.json`
  (0600), and `CHANGEBOOK_TOKEN` wins over both. Without a URL every server command fails.
- **`self-update`** (`commands/self-update.ts`) runs `claude plugin marketplace update` and `claude plugin update`.
- **The server** (`apps/api`, NestJS on Fastify) reads `HOST` (default `127.0.0.1`), `PORT` (default 3000),
  `CHANGEBOOK_DATA` (required), `CHANGEBOOK_PASSPHRASE` or `_FILE` (at least 12 characters) and `CHANGEBOOK_WEB_DIR`
  (`apps/api/src/lib/env.ts`). Its esbuild bundle leaves third-party packages external (`thirdParty: false`). The image
  installs them from a pruned lockfile.
- **The skill** (`plugin/skills/changebook/SKILL.md`, `references/feedback.md`):
  - It tells the owner to set the two variables in `~/.claude/settings.json` `env`.
  - After each publish it starts `changebook comments --wait` with the Bash tool's `run_in_background` and ends its
    turn; Claude Code wakes it when the wait prints the review.
  - `comments --wait [seconds]` exists (default 600 s).

**Other agents** (research of December 2026; the URLs are in the research notes of this change's review; claims
marked _unverified_ are checked in task 1)

| Agent                                            | Skills from                                                           | Installs a package                                                                                                                      | Plugin `bin/` on `PATH` | Woken when a background command ends                   |
| ------------------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------ |
| Claude Code                                      | `.claude/skills`, `~/.claude/skills`                                  | `.claude-plugin/` plugins from git marketplaces                                                                                         | yes                     | yes (`run_in_background`)                              |
| Codex CLI / IDE                                  | `.agents/skills` up to the repository root, `~/.agents/skills`        | Agent Plugins `plugin.json`; reads `.claude-plugin/marketplace.json` as a legacy marketplace; `codex plugin marketplace add owner/repo` | no                      | no (background terminals are polled) _unverified_      |
| Copilot CLI                                      | `.github/skills`, `.claude/skills`, `.agents/skills` and user folders | `copilot plugin install name@marketplace`; reads `.claude-plugin/plugin.json` and `marketplace.json`; Agent Plugins first               | no                      | no _unverified_                                        |
| VS Code agent mode                               | same as Copilot                                                       | agent plugins in Agent Plugins, Copilot or Claude format, from a git URL                                                                | no _unverified_         | _unverified_                                           |
| Antigravity (IDE, `agy`; Gemini CLI's successor) | `.agents/skills`                                                      | Agent Plugins or `.antigravity-plugin/`; `agy plugin install <github-url>`                                                              | _unverified_            | _unverified_                                           |
| Cursor (now Grok Build)                          | `.agents/skills`, `.cursor/skills`, `.claude/skills`                  | Agent Plugins or `.cursor-plugin/`                                                                                                      | no _unverified_         | _unverified_                                           |
| OpenCode                                         | `.opencode/skills`, `.claude/skills`, `.agents/skills`                | npm plugins (code, no skill bundle)                                                                                                     | no                      | _unverified_ (timeouts move to the background, v2.3.1) |
| Pi                                               | `.agents/skills`, `~/.agents/skills`                                  | `pi install git:…` or `npm:…` (`package.json` key `pi`)                                                                                 | no                      | with the `pi-bg-bash` extension                        |
| Amp, Cline, Goose, Kiro, Windsurf                | `.agents/skills` (Kiro `.kiro/skills`, Windsurf `.windsurf/skills`)   | Kiro: Agent Plugins                                                                                                                     | _unverified_            | _unverified_                                           |

**Cross-agent installers**

- **`npx skills add owner/repo`** (vercel-labs/skills) copies a skill into about 80 agents' folders. It installs the
  skill only, not a CLI.
- **MCP**: every agent supports it, but it fits a review that arrives hours later badly.

## Goals / Non-Goals

**Goals**

- One command to run changebook locally, without Docker.
- One command per agent to install it.
- The same skill text for every agent.
- No setup for the local case.
- One build feeding every channel.
- Nothing Claude-only left as a requirement.

**Non-Goals**

- Cloud agents: Codex cloud, Copilot coding agent, Cursor background agents. They cannot reach the owner's localhost;
  they come back with a reachable server, after multi-user support.
- An MCP server: a later change can wrap the same core.
- A native binary without Node: later, if Node 24 proves a hurdle.
- Several users.
- Windows services or launchd units for `serve`: documented as a hint, not built.

## Decisions

### D1 — The CLI on npm as `@syncrea/changebook`

The unscoped `changebook` is taken on npm by an unrelated package.

**What the package holds**

- `packages/cli` is published as `@syncrea/changebook`.
- `bin: { "changebook": "bin/changebook" }`, `engines.node >=24`, `type: module`.
- `files`: the two CLI files, the server bundle (D2), the web's files, `LICENSE`, `NOTICE` and the notices.

**One build feeds both channels**

- `bundle.mjs` keeps writing `plugin/bin/` (committed).
- A new `nx build-npm cli` assembles `packages/cli/dist/` from those same files plus the server and the web.
- So the plugin's and npm's `changebook` are byte-identical.

**Publishing**

- The release workflow (`add-public-release` D7) runs `npm publish --provenance --access public` with npm's trusted
  publishing, so no token is stored.
- The version is the product's (`add-public-release` D6).

### D2 — `changebook serve`: the server from the npm package

**How it runs**

- `changebook serve [--port <n>] [--host <addr>] [--data <dir>]` starts the API with the web's files in the same
  process.
- It holds no state of its own; everything is in the data folder.
- The server needs a startable entry: `apps/api` exports `startServer(config)`. `main.ts` keeps reading the
  environment and calls it.
- The npm build bundles the API with its third-party packages:
  - NestJS, Fastify and their dependencies are pure JavaScript.
  - NestJS's optional `require`s (microservices, websockets, class-validator) are marked external and never reached.
  - The server bundle is loaded only by `serve`.
- The image is unchanged: it still installs `node_modules` from the pruned lockfile.

**Defaults**

| Setting | Default                                                                                           | Why                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Host    | `127.0.0.1`                                                                                       | The model of version 1. Another host is allowed with a warning that points to SECURITY.md. |
| Port    | `4380`                                                                                            | Clear of the usual 3000, 4200, 5173 and 8080.                                              |
| Data    | `$XDG_DATA_HOME/changebook` (`~/.local/share/changebook`; `%LOCALAPPDATA%\changebook` on Windows) | The platform's place for application data.                                                 |

**The passphrase**

- On the first start, `serve` writes 32 random bytes as base64url to `<data>/passphrase` with mode 0600.
- It is used through the existing `CHANGEBOOK_PASSPHRASE_FILE`.
- It is never printed.

**On start**

- `serve` prints the URL and "open it with `changebook open`".
- It exits cleanly on SIGINT and SIGTERM.

**Port already in use**

- `serve` says so, and whether a changebook is answering there (`/api/health`).

### D3 — One-time login codes for the browser

`changebook open` asks the server for a code and opens `<server>/login?code=<code>` in the default browser
(`xdg-open`, `open`, `start`). If it cannot open one, it prints the link.

**The code**

- The CLI asks for it with its token: `POST /api/login-codes`.
- It is 32 random bytes, valid for 60 seconds, usable once, and kept only in memory.
- The web's login page exchanges it for a session (`POST /api/session` with `{ code }`), as the passphrase does today.
- The login page then removes the code from the address bar (`history.replaceState`).

**Why codes, not the passphrase**

- The passphrase never has to be shown or typed on the local setup.
- The same feature works for a server elsewhere: any logged-in CLI can open the web.

**Limits**

- Codes are rate-limited like logins.
- A used or expired code is refused with the same 401 as a wrong passphrase.

### D4 — No setup on the local machine

Credentials are resolved in this order:

1. `CHANGEBOOK_TOKEN`.
2. `--server` or `CHANGEBOOK_URL`, with a stored token or `CHANGEBOOK_PASSPHRASE`. This is today's behaviour.
3. Without a URL: the local server, `http://127.0.0.1:4380` (or the port written by `serve` to `<data>/server.json`).
   Its passphrase is read from `<data>/passphrase` by the same user and exchanged for a stored token, as with the
   environment variable.

A command that finds no local server says: "no changebook server at http://127.0.0.1:4380 — start one with
`changebook serve`".

`changebook login` stays for a server elsewhere. Settings in an agent's own configuration are no longer needed; the
variables remain for a remote server and for CI.

### D5 — One plugin folder in every agent's format

`plugin/` holds:

- `.claude-plugin/plugin.json`: Claude Code, as today. Copilot CLI and VS Code read it too.
- `plugin.json` at the folder's root: Agent Plugins 1.0, with `$schema`, `name`, `version`, `description`, `author`,
  `license`, `repository` and `keywords`. `skills/` is found without a field. Codex, Copilot (first), VS Code, Cursor,
  Antigravity and Kiro read it.
- `skills/changebook/`: the skill (D6).
- `bin/`: the CLI. Only Claude Code puts it on the `PATH`; the skill falls back to npm elsewhere (D6).

The repository root gets `.claude-plugin/marketplace.json`, the marketplace `changebook`, listing the plugin with the
relative source `./plugin`. Install lines per agent:

| Agent       | Install                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| Claude Code | `/plugin marketplace add syncrea/changebook`, then `/plugin install changebook@changebook`               |
| Copilot CLI | `copilot plugin marketplace add syncrea/changebook`, then `copilot plugin install changebook@changebook` |
| Codex       | `codex plugin marketplace add syncrea/changebook`, then install `changebook` in `/plugins`               |
| VS Code     | the marketplace `syncrea/changebook` added in the Agent Customizations editor, then `changebook`         |
| Antigravity | `agy plugin install https://github.com/syncrea/changebook/plugin` (subfolder form, unverified)           |

Corrected after checking the agents' documentation (December 2026, sources in `docs/agents.md`): the plugin sits in
`plugin/`, not at the repository's root, so a bare repository install (`copilot plugin install syncrea/changebook`,
"Chat: Install Plugin from Source" with the repository URL, `agy plugin install https://github.com/syncrea/changebook`)
finds no plugin; Copilot's direct form would be `syncrea/changebook:plugin`, which GitHub calls deprecated. Codex's
`marketplace add` only registers the marketplace; the install happens in `/plugins`.

If a client needs a manifest of its own (`.cursor-plugin/`, `.antigravity-plugin/`) to find the plugin in a
subfolder, task 1 adds it there, generated from the same fields.

Every other agent gets `npx skills add syncrea/changebook --skill changebook` (OpenCode, Pi, Amp, Cline, Goose,
Windsurf) plus the CLI from npm. `--skill` because the repository's own OpenSpec skills in `.claude/skills` are found
too; the `changebook` skill is found through `.claude-plugin/marketplace.json` (without it, `skills` 1.5.18 does not
find it). `version-sync` (`add-public-release` D6) writes the version into all manifests.

The owner's private marketplace keeps working with its `git-subdir` source on `plugin/`.

### D6 — The skill speaks to every agent

**Finding the CLI**

- "Run `changebook`. If it is not found, install it once with `npm i -g @syncrea/changebook`, or run every command
  as `npx -y @syncrea/changebook <command>`."
- A version mismatch with the server is caught by the existing check ("update: `changebook self-update`").

**Setup**

- "The owner runs `changebook serve` (or a server elsewhere, with `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` in the
  agent's environment)."
- "If the CLI says no server is running, ask the owner to start it; do not start it yourself." It is the owner's
  long-running process.
- The mentions of `~/.claude/settings.json` go.

**Waiting for the review**, after each publish, picking the first that the agent has:

1. **A background command whose end wakes you.** Claude Code's `run_in_background`, and Pi with `pi-bg-bash`: start
   `changebook comments --wait 86400` that way and end the turn, as today.
2. **Otherwise, a foreground wait** within the agent's command time limit: `changebook comments --wait <seconds>`,
   repeated while the owner is expected soon, at most about 30 minutes in all.
3. **Otherwise, end the turn** with the URL and "say _continue_ when you have sent your review". On the next turn,
   start with `changebook comments`.

The agent-neutral text names Claude Code only where its feature is meant ("in Claude Code: …").

The descriptions in the frontmatter stay as they are. The `name` field and the folder keep the Agent Skills rules:
lowercase, under 64 characters, a description under 1024 characters.

### D7 — `self-update` updates the way the CLI was installed

`self-update` looks at its own path, `import.meta.url` resolved:

| Where it runs from                                                                        | What it does                                                                           |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| A Claude Code plugin folder (`CLAUDE_PLUGIN_ROOT` set, or a path under `.claude/plugins`) | Runs `claude plugin` as today; prints the commands when `claude` is not on the `PATH`. |
| An npm global install (the path is under `npm root -g`)                                   | Runs `npm i -g @syncrea/changebook@latest`.                                            |
| An npx cache                                                                              | Says that `npx -y @syncrea/changebook@latest` fetches the newest.                      |
| Anywhere else                                                                             | Prints the npm, Claude Code and `npx skills update` lines.                             |

The skill's copy installed by `npx skills` is updated with `npx skills update`; the CLI prints that line too.

### D8 — Supported agents, verified, not assumed

`docs/agents.md` lists, per agent:

- the install lines;
- where the skill lands;
- how the CLI is found;
- which waiting mode it uses;
- the date and version it was last checked with by hand.

**Tested end to end in CI**

- The CLI and the server, as `apps/e2e` does today, plus `serve` from the packed npm tarball.

**Checked by hand before each minor release**

- One round per supported agent: install, publish the example, a review, the agent answers.
- Recorded in `docs/agents.md`.

**Supported in version 1**

- Claude Code, Codex CLI, Copilot CLI, VS Code, Cursor, Antigravity, OpenCode and Pi.

Everything else that reads Agent Skills is "should work", until someone confirms it.

## Risks / Trade-offs

- **The research is a snapshot.** Agent formats change monthly, and some claims above are unverified. Task 1 verifies
  before anything is built on them. `docs/agents.md` carries the date.
- **Bundling NestJS** may hit dynamic `require`s that esbuild cannot see. If so, the npm package ships the API's
  `node_modules` from the pruned lockfile instead, as the image does: larger, same behaviour.
- **The local passphrase file** is readable by any process of the same user. That is the same trust as the
  credentials file and the agents themselves; SECURITY.md says so.
- **`npx -y @syncrea/changebook`** without a pinned version can fetch a CLI newer than the server. The existing
  version check refuses it with a clear message, and `serve` from the same package is the same version.
- **A foreground wait** blocks the agent's session while it waits. It is bounded and only used where nothing better
  exists.
- **Two manifests in `plugin/`** can drift. `version-sync` writes both, and a spec compares their shared fields.
