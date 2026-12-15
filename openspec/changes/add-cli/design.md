# Design: the `changebook` CLI

## Context

The format library (`add-bundle-format`) does the reading, checking, indexing and packing; the API (`add-api`)
defines the routes. The CLI is thin over both, like origami's `packages/commands`: it parses arguments, runs git,
reads and writes files, and prints. Its users are mostly agents, so every command has stable output, `--json` where
the output is data, and exit codes (0 ok, 1 findings or a refusal, 2 wrong use, 3 server unreachable or 401).

## Goals / Non-Goals

**Goals:** an agent can go from "the change is committed" to "version 1 is published" with four commands and one
file it writes itself (`walkthrough.md`); from "feedback arrived" to "version 2 is published" with three; nothing
the CLI writes needs editing by hand except the walkthrough, the summary and the notes.

**Non-Goals:** writing the walkthrough (the agent's job, taught by the skill), interactive menus, managing git
branches, applying patches.

## Decisions

### D1 One file, shipped inside the agent plugin (the one source of truth)

`packages/cli` is bundled by esbuild into one file (`#!/usr/bin/env node`, Node 24, all dependencies inlined, no
`node_modules`) and written to **`plugin/bin/changebook`** (executable, committed). The plugin (`add-agent-skill`) is
what agents install; Claude Code puts a plugin's `bin/` on the `PATH` of its Bash tool while the plugin is enabled, so
`changebook` is simply there, and it is always the CLI version the plugin's skill describes. The server does not
serve the CLI.

- **One version**: `plugin/.claude-plugin/plugin.json` `version` equals `packages/cli/package.json` `version`; a release
  bumps both, rebuilds the file and commits it. A spec (part of `npm test`) fails when the committed file differs
  from a fresh build or the versions differ, so the plugin never ships a stale CLI.
- **Compatibility with the server**: every call sends `X-Changebook-Cli: <version>`; the CLI reads `apiVersion` and
  `formats` from `GET /api/meta` once per run and refuses (exit 1) when the server's API version is not the one it
  speaks or the server does not read its bundle format, saying "update the plugin: `changebook self-update`". The
  server's image and the plugin are released from the same commit, so they match.
- **`self-update`** (the owner wants one) updates through Claude Code, not by overwriting itself: it runs
  `claude plugin marketplace update syncrea` and `claude plugin update changebook@syncrea` and tells the agent to
  reload plugins (`/reload-plugins`) or start a new session. Without `claude` on the `PATH` it prints those commands.
  So the plugin stays the only source; a CLI never differs from its skill.
- Outside Claude Code (a script, CI), the same file runs with `node plugin/bin/changebook` from a checkout of this
  repository.

_Alternatives_: the server hands out the CLI at `/cli/changebook.mjs` and the CLI replaces itself from there
(rejected: two copies, one in the plugin and one on disk, that can differ from the skill); an npm package (no
private registry, and it would be a third copy).

### D2 Where a bundle lives while it is made

`changebook init [<id>]` in a git repository creates `.changebook/<id>/` at the repository's root and adds
`.changebook/` to `.git/info/exclude` (local only; nothing in the product's history changes). `<id>` defaults to
the OpenSpec change if one is named (`--openspec <change>`), else to the branch name made into a slug. Every later
command finds its bundle by `--bundle <id>`, else the only bundle in `.changebook/`, else it asks for `--bundle`
(exit 2). A bundle folder also holds `.state.json` (the server URL it was published to and the last published
version) — not part of the bundle (`pack` leaves it out).

### D3 `init` fills what git knows

`bundle.json` gets `format: 1`, `id`, `version: 1`, `title` (from the OpenSpec proposal's first heading, else the
branch), `summary: ""` (to be written: deliberately empty, which the format's schema refuses, so `check` and
`publish` fail with `schema: summary` until the agent writes it, and `init` ends by saying so), `repo.name` (the
root folder's name, or the remote's last path part), `repo.remote` and `repo.branch` from git, `base` =
`git merge-base <default branch> HEAD` (or `--base <ref>`), `head` = `HEAD`, `author` (from `--author`, else `CHANGEBOOK_AUTHOR`, else the token's name), `status: in-review`,
`createdAt`, `files: []`, `tool`. `walkthrough.md` gets the title, a comment line with the writing rules' short form,
and one `##` step per OpenSpec task group (if any) as a starting point. `init` then runs `add-patch` and, with
`--openspec`, `add-openspec`.

### D4 `add-patch` is the only way the patch gets in

`add-patch [--base <ref>] [--head <ref>]` resolves both to full hashes, writes `changes.patch` with exactly the git
command of the format's D5, parses it with the format's parser, writes `files/before/…` (`git show <base>:<old path>`)
and `files/after/…` (`git show <head>:<path>`) as bytes, leaves out binary and too-large files with their `omitted`
mark, and rewrites `bundle.json`'s `base`, `head` and `files`. It removes files of an earlier run that no longer
belong. It warns when the working tree has uncommitted changes to touched files ("not in the bundle"). Running it
again after new commits is how a version picks up new code.

### D5 `add-openspec`

`add-openspec <change>` copies `openspec/changes/<change>/` (or, if archived, the newest
`openspec/changes/archive/*-<change>/`) into the bundle's `openspec/`: `proposal.md`, `design.md`, `tasks.md`,
`specs/**/spec.md`; other files are left out with a warning. It sets `bundle.json` `openspec`. Running it again
replaces the folder.

### D6 `refs` lists what can be linked

`changebook refs [patch|code|spec|openspec|walk] [--file <path>] [--json]` prints every target of the index with its
reference and label, so an agent copies references instead of counting lines:

```
patch:src/greet.ts                 diff of src/greet.ts (modified, +6 −3)
patch:src/greet.ts#hunk-1          @@ -1,5 +1,8 @@
patch:src/greet.ts#L1-L2           added: export const greet = (name?: string): string =>
patch:src/greet.ts#L4-L7           added: export const main = (argv: readonly string[]): void => {
spec:greeting#greet-by-name        Requirement: Greet by name
openspec:design#d1                 D1 A missing value falls back
walk:first-the-greeting-takes-a-name/1   paragraph: [`greet`](patch:src/greet.ts#L1-L2) gets an optional …
```

For `patch` it lists each hunk and each run of added (and, with `--old`, deleted) lines as a range, which are the
ranges a walkthrough most often names.

### D7 `check` and `pack`

`check [--json]` runs the format's `checkBundle` on the folder and prints findings as `walkthrough.md:14 error
unresolved-reference: …` (exit 1 on any error), then a one-line summary ("12 references, 3 diagrams, 9 of 12 files
mentioned"). `pack [--out <file>]` checks, then writes `<id>-v<version>.tar.gz` with the format's `packBundle`.

### D8 Credentials: environment variables first, `login` as well

Agents get the server and the passphrase from the environment, which the owner sets once in the agents' settings
(`~/.claude/settings.json` `env`): **`CHANGEBOOK_URL`** (the server, e.g. `https://changebook.example.lan`) and
**`CHANGEBOOK_PASSPHRASE`**. On the first call that needs the server and has no stored token for it, the CLI exchanges
the passphrase for a token named `<user>@<host>` (`POST /api/tokens`) and stores `{ server, token, name }` in
`$XDG_CONFIG_HOME/changebook/credentials.json` (default `~/.config/…`, mode 0600, one entry per server); later calls
use the token. When the stored token is refused (revoked, or the passphrase changed), it exchanges the passphrase
again once. The passphrase itself is never stored, printed or sent anywhere but `POST /api/tokens`.

`login [--server <url>] [--name <name>]` stays for machines without the variables: it asks the passphrase on stderr
with hidden input and stores the token the same way. The server comes from `--server`, else `CHANGEBOOK_URL`, else
the only entry in the file. `CHANGEBOOK_TOKEN` overrides everything (for CI-like use). `logout` revokes the token in
use (`CHANGEBOOK_TOKEN`, else the stored one) with `DELETE /api/session` sent as that token, and removes a stored
entry.

### D9 `publish` sets the version and carries the answers

`publish [--note <text> | --note-file <file>] [--draft]`:

1. Asks the server for the bundle (`GET /api/bundles/:id`, 404 means new): `version` becomes the latest + 1 (1 if
   new), and is written into `bundle.json`. For version 2 and later a note is required (from the flag, else an
   existing `versionNote`; exit 2 if there is none).
2. Refuses a format newer than the server's `formats` (exit 1, "update the server").
3. Runs `check` (exit 1 on errors), packs, uploads to `POST /api/bundles/:id/versions`.
4. On 201: prints the URL and warnings, records the version in `.state.json`, clears `addresses` and `versionNote`
   in `bundle.json` so the next round starts empty. On 409 `version-conflict`: says someone else published
   version N and suggests `pull` (exit 1). On 400: prints the server's findings like `check`.

### D10 Reading and answering feedback

- `comments [--state open|resolved|all] [--version <n>] [--json] [--wait [<seconds>]]` prints threads placed into the
  latest version (or `--version`), each with where it is for an agent: `src/guard.ts:12-13 (moved from 10-11 in v1)`,
  `walkthrough step "Then the passkey", paragraph 3`, `spec greeting / Greet by name`, the quote, the snapshot when
  the placement is `changed` or `outdated`, the body and the replies. Above them it prints the reviews that matter
  now (round, version, verdict, body): those sent since the latest version was published, and earlier ones with a
  listed thread (`--state all`: every review), so an overall comment or an approve relayed by an orchestrator is not
  lost; `--json` is `{ reviews, threads }`. `--wait` first prints the reviews since the
  last one this folder saw (recorded in `.state.json`); if there are none it long-polls (`GET /reviews?after=&wait=`)
  until one arrives or the time (default 600 s, in 120 s polls) is up (exit 0 with "no feedback yet"). A poll that
  cannot reach the server, gets no answer within its time plus 30 s, or is answered 502/503/504 (the proxy while the
  server restarts) is tried again after 1, 2, 5, 15, then every 30 s, with a line on stderr, until the time is up;
  then the failure exits 3. So an agent can wait a day in the background (add-agent-skill) across restarts.
- `address <thread> <reply>` (or `--reply-file`) adds `{ comment, reply }` to `bundle.json` `addresses` (replacing an
  earlier one for the same thread): the answer goes out with the next `publish`.
- `reply <thread> <text>`, `resolve <thread> [--reply <text>]`, `reopen <thread> [--reply <text>]` act at once
  (for questions that need no new version).
- `status <draft|in-review|merged|closed>` sets the change's status; `open` prints the change's URL.
- `pull [<id>] [--version <n>]` downloads a version's archive and unpacks it into `.changebook/<id>/` (refusing to
  overwrite a folder with changes since its last publish unless `--force`).

### D11 Output and errors

Human text by default, `--json` for data commands (`refs`, `check`, `comments`, `publish`), always on stdout; progress
and warnings on stderr. Server errors print their `code` and `message`. The token and the passphrase never appear in
output, errors or `--json`.

## Risks / Trade-offs

- **`.changebook/` is not committed** → the bundle is on the server after publishing and can be pulled again; a
  machine that loses the folder before publishing loses only generated files and the walkthrough draft.
- **The CLI runs git** → any git ≥ 2.30; the spec suite creates throwaway repositories with `git init` in temp
  folders (as origami's specs do).

## Decided with the owner

1. **`.changebook/` stays local** to each checkout (`.git/info/exclude`), never committed with the product (D2).
2. **Self-update**: yes, through the plugin (D1); the plugin is the one source of the CLI, the server serves none.
3. **Credentials** from `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE`, with `login` still possible (D8).
4. **The patch comes from commits only** (D4; `add-bundle-format` D5).
