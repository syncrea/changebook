# Contributing to changebook

Thank you for helping. changebook is small and opinionated: it is built for one person reviewing their own coding
agents' work, and it stays few in dependencies and plain in its code. This page says how to build it, how a change is
proposed and what a pull request needs.

## Before you start

- **A bug**: open an issue with the version, your agent and your platform (the form asks for them).
- **A feature or a structural change**: open an issue first, or propose it as an OpenSpec change (below), so we agree
  on the what and why before anyone writes code.
- **A vulnerability**: do not open an issue; see [SECURITY.md](SECURITY.md).

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

## Build and test

Node 24 (`.nvmrc`); dependencies are pinned exactly (`.npmrc` has `save-exact`).

```bash
npm ci --ignore-scripts
npm run build        # the format's declarations, plugin/bin/changebook{,-mermaid.mjs}, apps/api/dist, apps/web/dist
npm test             # every project's tests
npm run typecheck
npm run lint
npm run format       # Prettier
npm run check:private
npx -y @fission-ai/openspec validate --all
npx playwright install chromium   # once, then:
npm run e2e                       # a review round end to end against the built server, web and CLI
npx nx docker-build image && npx nx smoke image   # the container image and its smoke check (needs Docker)
```

One project or one test: `npx nx test format`, `npx nx test format -- -t "name"`. A local server and the web:
`npx nx serve api` (on `127.0.0.1:3000`; set `CHANGEBOOK_DATA` and `CHANGEBOOK_PASSPHRASE`) and `npx nx serve web`.

To try the local build as it ships: `npm run local` builds the npm package (the CLI, the server and the web in
`packages/cli/dist`) and serves it on `127.0.0.1:4381` until Ctrl+C, with its data in `tmp/local` (kept between runs;
delete the folder to start over). `npm run local:open` opens the web there, logged in. Point an agent or the CLI at it
with `CHANGEBOOK_DATA=tmp/local` and `CHANGEBOOK_URL` unset: the CLI then finds the server and its passphrase in the
data folder. The port keeps it apart from an installed `changebook serve` on 4380.

`npm run local:claude` starts Claude Code on the same server with this checkout's plugin: the skill and the CLI from
`plugin/` (built first) stand in for an installed `changebook` plugin for that session only, and the session's
settings point the CLI at `tmp/local`, also when your own settings set `CHANGEBOOK_URL`. Arguments after `--` go on to
`claude` (`npm run local:claude -- --resume`). Start `npm run local` first.

The CLI is committed as a bundle (`plugin/bin/`) with its third-party notices (`plugin/THIRD_PARTY_NOTICES.md`): after
a change to `packages/cli` or `packages/format`, run `npx nx build cli` and commit the result. A spec fails when they
are stale.

[AGENTS.md](AGENTS.md) has the map of the repository, the traps and the conventions; the guidelines in
[docs/guidelines/](docs/guidelines/) (TypeScript, Angular, testing) are binding, and
[docs/design/DESIGN.md](docs/design/DESIGN.md) is binding for the web.

## The OpenSpec flow

Behaviour is specified with [OpenSpec](https://github.com/Fission-AI/OpenSpec): a change starts as a proposal in
`openspec/changes/<name>/` (`proposal.md`, `design.md` with its decisions, `tasks.md`, and spec deltas under
`specs/`), is built task by task, and is archived into `openspec/specs/` when it is done. A bug fix that changes no
requirement needs no OpenSpec change. `add-bundle-format` is the contract every package builds on: a change to the
bundle format or the API starts with its specs.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/) with the package as scope: `feat(format): ...`,
  `fix(api): ...`, `docs(openspec): ...`, `chore: ...`.
- One concern per commit; every commit builds, and its tests, typecheck and lint are green.
- A pull request says what and why, names the OpenSpec change if there is one, and lists the checks you ran (the
  template asks for it). CI runs them again.
- New dependencies are rare: pure JavaScript, no install scripts, and a licence on the allowlist of
  `scripts/third-party-notices.mjs`. Say why in the pull request.

## Changes written by agents

Changes written with a coding agent are welcome under the same rules: the agent reads [AGENTS.md](AGENTS.md), and you
stay responsible for what you submit. A changebook of the change makes a good pull request description: link it, or
paste its walkthrough.

## Licence

changebook is licensed under the [Apache License 2.0](LICENSE). By contributing, you agree that your contributions are
licensed under the same terms (section 5 of the licence); no separate agreement is needed.
