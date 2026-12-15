# Tasks

After `add-public-release` groups 1 and 5 (licence, release workflow). Group 1 first: it decides what the later groups
build on.

## 1. Verify the research

- [ ] 1.1 Per agent in the design's table (Claude Code, Codex CLI, Copilot CLI, VS Code, Cursor, Antigravity, OpenCode,
      Pi): install a test plugin with both manifests from a test repository; record whether the skill is found, from
      where, whether `bin/` is on the `PATH`, and how a long command can wait. Results into `docs/agents.md` (D8).
- [ ] 1.2 `npx skills add` against the test repository: which agents get the skill from `plugin/skills/changebook`.
- [ ] 1.3 Adjust D5/D6 where a claim did not hold (a client-specific manifest, a different waiting mode).

## 2. The server as a function and the login codes

- [x] 2.1 `apps/api`: export `startServer(config)`; `main.ts` uses it; specs unchanged (D2).
- [x] 2.2 `POST /api/login-codes` and `POST /api/session` with `{ code }`, rate-limited, in-memory, one use, 60 s (D3);
      the contract in `@changebook/format`; specs.
- [x] 2.3 `apps/web`: the login page exchanges `?code=` and clears it from the address bar; spec.

## 3. The CLI

- [x] 3.1 `changebook serve` (D2): defaults, data folder, passphrase file, `server.json`, port in use, signals;
      specs with a temporary data folder.
- [x] 3.2 Local defaults in the credential resolution and the "no server" message (D4); specs.
- [x] 3.3 `changebook open` (D3); spec with a stubbed browser opener.
- [x] 3.4 `self-update` per channel (D7); specs per path.

## 4. The npm package

- [x] 4.1 `packages/cli/package.json` publishable (`@syncrea/changebook`, `bin`, `files`, `engines`, `license`,
      `repository`); `nx build-npm cli` assembling the CLI files, the server bundle and the web (D1, D2).
- [ ] 4.2 The server bundle with its third-party packages (or the pruned `node_modules` fallback); its notices
      (`add-public-release` D2).
- [x] 4.3 The e2e check also runs against `npm pack`'s tarball installed into a temporary prefix: `serve`, publish,
      review, comments.
- [x] 4.4 The release workflow publishes with provenance and trusted publishing; the owner sets up the npm organization
      and the trusted publisher.

## 5. The plugin and the marketplace

- [x] 5.1 `plugin/plugin.json` (Agent Plugins) and any manifest task 1.3 asked for; `version-sync` writes them; a spec
      compares the shared fields (D5).
- [x] 5.2 `.claude-plugin/marketplace.json` at the root with the source `./plugin` (D5).

## 6. The skill and the docs

- [x] 6.1 `SKILL.md` and `references/feedback.md` rewritten agent-neutral: finding the CLI, setup with `serve`, the
      three waiting modes (D6).
- [x] 6.2 `docs/agents.md` (D8) and the README's install section per agent.
- [ ] 6.3 The manual round per supported agent before the first public release, recorded in `docs/agents.md`.
