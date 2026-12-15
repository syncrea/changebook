## v0.4.0 — 2026-12-15

### New

- **changebook is open source.** Apache-2.0, on GitHub at `syncrea/changebook`, with the image on
  `ghcr.io/syncrea/changebook` (amd64 and arm64) and the CLI on npm as `@syncrea/changebook`.

  **One command runs it on your machine.** `changebook serve` starts the server and the web on `127.0.0.1:4380`, with
  its data in `~/.local/share/changebook` and a passphrase it makes itself; the CLI on the same machine finds it without
  any setting. `changebook open` opens the web already logged in, through a one-time code.

  **Works with more coding agents.** The plugin ships for Claude Code and in the Agent Plugins format (Codex, Copilot,
  VS Code, Cursor, Antigravity), the repository is its own marketplace, and `npx skills add syncrea/changebook --skill
  changebook` covers the others; the skill waits for a review in the best way each agent offers. `changebook
  self-update` updates the way the CLI was installed. `docs/agents.md` has the install lines.

  **Security updates.** zod 4.6.7 (memory exhaustion while validating oversized input) and DOMPurify 3.5.1.