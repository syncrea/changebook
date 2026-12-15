# changebook CLI

`changebook` builds a change bundle in a product's repository, checks it, publishes it to the changebook server
and works through the owner's feedback. Everything a machine can do (the patch, the files, the file list, the
OpenSpec change, the checks, the archive, the version number, fetching and answering comments) it does; the agent
writes the story (`walkthrough.md`) and the summary.

## Install

From npm (Node 24): `npm i -g @syncrea/changebook`, or every command as `npx -y @syncrea/changebook <command>`. The
npm package also holds the server and the web: `changebook serve` runs them on `http://127.0.0.1:4380` with the data
in `$XDG_DATA_HOME/changebook` (`--port`, `--host`, `--data`; `CHANGEBOOK_DATA`), makes a passphrase on its first
start (`<data>/passphrase`, 0600, never printed) and records its address in `<data>/server.json`. In a terminal it
prints a login link (one use, within 10 minutes) and takes keys: `l` a new link, `o` the browser logged in, `q` stop.
`changebook open [<id>]` opens the web logged in with a one-time link (`--print` prints the page's URL).

The same CLI ships inside the `changebook` Claude Code plugin as `plugin/bin/changebook` (byte for byte the npm
package's); while the plugin is enabled, `changebook` is on the `PATH` of the Bash tool. Beside it,
`plugin/bin/changebook-mermaid.mjs` holds Mermaid's parser (the version the web pins, with DOMPurify stubbed out: it
only parses); `check`, `publish` and `pack` load it when the walkthrough has diagrams, and warn `mermaid-unchecked`
without it. `changebook self-update` updates the CLI the way it was installed: Claude Code's plugin commands for the
plugin (reload the plugins or start a new session afterwards), `npm i -g @syncrea/changebook@latest` for a global npm
install; otherwise it prints how.

Without any setting the CLI talks to the local server of `changebook serve` with its passphrase file. For a server
elsewhere, set:

| Variable                | What                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------- |
| `CHANGEBOOK_URL`        | The server, e.g. `https://changebook.example.org`                                        |
| `CHANGEBOOK_PASSPHRASE` | Exchanged once for a token named `<user>@<host>`, stored in `~/.config/changebook/` 0600 |
| `CHANGEBOOK_TOKEN`      | A token to use instead of everything else (`changebook token --name <agent>`, CI)        |
| `CHANGEBOOK_AUTHOR`     | The bundle's author (default: the token's name)                                          |

Or `changebook login --server <url>` asks the passphrase (hidden) and stores a token; `logout` revokes it. For an
agent elsewhere (a container, another machine), `changebook token --name <agent>` makes a token that is not stored
here and prints `CHANGEBOOK_URL=…` and `CHANGEBOOK_TOKEN=…` for it; `token list` and `token revoke <name-or-id>`.

## The flow

```bash
# the plan (the OpenSpec change) is committed on its branch
changebook init --plan --openspec add-name # .changebook/add-name/: bundle.json (phase: plan), patch, files, openspec, a walkthrough skeleton
changebook refs code --file src/greet.ts --match "export const greet"   # lines of code the plan does not touch yet
changebook check                           # copies the files code: links name into files/context/, checks diagrams
changebook publish                         # version 1, the plan; prints its URL
# after "Approve plan": build and commit (in another worktree: `changebook pull add-name` first)
changebook phase build                     # the next version is the build
changebook add-patch                       # the patch grows from the plan documents to the whole change
# (a small fix may skip the plan: `changebook init --openspec add-name` starts a build)
changebook refs patch --file src/greet.ts  # the references to link, instead of counting lines
# write walkthrough.md and the summary in bundle.json
changebook check                           # findings as file:line, exit 1 on an error
changebook publish                         # version 1; prints its URL

changebook comments --wait                 # waits for the owner's review (600 s), prints its threads where they sit
changebook address c_7k2qm4xd9a "Done: …"  # an answer that goes out with the next version
changebook add-patch                       # after new commits
changebook publish --note "What changed"   # the next version with the answers; the threads are resolved in it
changebook status merged                   # after merging the branch
```

## Commands

| Command                                                                             | What                                                                                           |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `init [<id>] [--base <ref>] [--openspec <change>] [--author <text>] [--plan]`       | Starts `.changebook/<id>/` (kept out of git through `.git/info/exclude`); a plan with `--plan` |
| `phase [plan\|build]`                                                               | Prints the phase, or sets what the next version is (no server)                                 |
| `add-patch [--base <ref>] [--head <ref>]`                                           | Rewrites `changes.patch`, `files/` and the file list from `base..head`                         |
| `add-openspec <change>`                                                             | Copies the OpenSpec change (or its newest archived copy)                                       |
| `refs [patch\|code\|spec\|openspec\|walk] [--file <path>] [--old] [--json]`         | Every linkable target with its reference                                                       |
| `refs code --file <path> [--match <text>]`                                          | Every line of any file at the bundle's head, touched or not                                    |
| `check [--json]`                                                                    | The format's checks and Mermaid's parser; a summary line                                       |
| `pack [--out <file>]`                                                               | Checks, then writes `<id>-v<version>.tar.gz`                                                   |
| `publish [--note <text> \| --note-file <file>] [--draft] [--json]`                  | The next version with its answers; refused when the server is ahead                            |
| `pull [<id>] [--version <n>] [--force]`                                             | Unpacks a published version (not over unpublished work without `--force`)                      |
| `comments [--state open\|resolved\|all] [--version <n>] [--json] [--wait [<s>]]`    | The threads where they sit, or the next review                                                 |
| `address <thread> [<reply>] [--reply-file <file>]`                                  | Answers a thread with the next publish                                                         |
| `reply <thread> <text>`, `resolve <thread> [--reply <text>]`, `reopen …`            | Acts on a thread at once                                                                       |
| `status <draft\|in-review\|merged\|closed>`                                         | Sets the change's status                                                                       |
| `open [<id>] [--print]`                                                             | Opens the web logged in (a one-time link), on the change or the list; `--print` prints the URL |
| `serve [--port <n>] [--host <addr>] [--data <dir>]`                                 | The server and the web on this machine (npm package only)                                      |
| `token --name <agent> [--json]`, `token list [--json]`, `token revoke <name-or-id>` | Tokens for agents elsewhere: made (printed once), listed, revoked                              |
| `login`, `logout`, `self-update`                                                    | Credentials and updates                                                                        |

`check`, `publish`, `pack` and `add-patch` first bring `files/context/` in line with the `code:` references: every
referenced file the patch does not touch is copied from git at the bundle's head (text up to 2 MiB), every other
copy removed; they print `context: 3 files (src/guard.ts, …)`. A path missing at head stays unresolved, saying so.

One holder at a time: `publish` refuses (exit 1, nothing uploaded) when the server has a version after the one this
folder last published or pulled, or when the folder never synced and the id exists: "v3 of `<id>` was published by …
after this folder's v2". Continue someone else's bundle with `changebook pull <id>` first. When the folder's phase
is `plan` and the server approved a plan version, `publish` prints a hint to run `changebook phase build`.

Bundle commands take `--bundle <id>` when `.changebook/` holds more than one bundle; server commands take
`--server <url>`.

Exit codes: 0 ok, 1 findings or a refusal (also a server of another API version: `changebook self-update`), 2 wrong
use, 3 server unreachable or credentials refused. Output goes to stdout, progress and warnings to stderr; the
passphrase and the token never appear in either.
