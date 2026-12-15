## ADDED Requirements

### Requirement: The CLI is published on npm

The CLI SHALL be published as `@syncrea/changebook` with the product's version, a `changebook` binary, Node 24 as its
engine, no install scripts, the server and the web for `serve`, and its licence and notices; with provenance, from the
release workflow only. Its `changebook` SHALL be byte-identical to the plugin's.

#### Scenario: Installing from npm

- **WHEN** someone runs `npm i -g @syncrea/changebook` and then `changebook --version`
- **THEN** it prints the version of the release, and `changebook serve` starts the server

#### Scenario: Running without installing

- **WHEN** an agent runs `npx -y @syncrea/changebook status`
- **THEN** the CLI runs from npm's cache with the same behaviour as an installed one

### Requirement: The plugin installs in every agent's format

`plugin/` SHALL hold a Claude Code manifest (`.claude-plugin/plugin.json`) and an Agent Plugins manifest
(`plugin.json`) with the same name, version, description and licence, the skill under `skills/`, and the CLI under
`bin/`; the repository root SHALL hold `.claude-plugin/marketplace.json` listing the plugin from `./plugin`.

#### Scenario: Claude Code from the public repository

- **WHEN** someone runs `/plugin marketplace add syncrea/changebook` and installs `changebook@changebook`
- **THEN** a new session has the skill, and `changebook --version` prints the plugin's version

#### Scenario: Copilot CLI or Codex

- **WHEN** someone installs the plugin from `syncrea/changebook` with Copilot CLI or Codex
- **THEN** the agent has the skill, and the skill reaches the CLI through the `PATH` or npm

#### Scenario: An agent without plugins

- **WHEN** someone runs `npx skills add syncrea/changebook --skill changebook` for OpenCode or Pi
- **THEN** the skill is in that agent's skills folder and works with the CLI from npm

### Requirement: Supported agents are listed and checked

`docs/agents.md` SHALL list each supported agent with its install lines, where the skill lands, how the CLI is found,
its waiting mode, and the date and version of its last manual check; a minor release SHALL be preceded by a manual
review round with each supported agent.

#### Scenario: Before a minor release

- **WHEN** the owner prepares `v0.5.0`
- **THEN** `docs/agents.md` shows a check of each supported agent no older than that release's preparation
