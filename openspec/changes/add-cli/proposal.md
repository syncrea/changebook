# Proposal: the `changebook` CLI

## Why

A coding agent should spend its effort on the story (the walkthrough and its diagrams), not on copying files,
computing line numbers or crafting HTTP requests. Everything about a bundle that a machine can do (the patch, the
before and after files, the file list, the OpenSpec change, the checks, the archive, the upload, the version number,
fetching and answering comments) the CLI does, deterministically, the same way every time.

## What Changes

- **`packages/cli`**, the `changebook` command, bundled into one dependency-free file shipped in the agent plugin as
  `plugin/bin/changebook` (on the agents' `PATH` while the plugin is enabled), so the CLI is always the version its
  skill describes; it checks the server's API version and updates itself through the plugin.
- **Building a bundle** in the product's repository: `init` (folder under `.changebook/<id>/`, `bundle.json` from git,
  a walkthrough skeleton), `add-patch` (the patch, the files, the file list from `base..head`), `add-openspec` (copies
  the OpenSpec change), `refs` (lists every target an agent can link, with its reference), `check` (the format's
  checks with file:line findings), `pack`.
- **Talking to the server**: credentials from `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` (exchanged once for a
  named token), or `login`; `publish` (check, pack, upload, next version number,
  version note and addressed comments), `pull`, `status`, `comments` (threads with where they sit, as text or JSON,
  and `--wait` for the next review), `reply`, `resolve`, `reopen`, `open`.
- **Answering feedback** is a guided flow: `comments` shows each thread with its file and lines or step; `address
<thread> "<reply>"` records the answer in `bundle.json`; the next `publish` sends version N+1 with them.

## Capabilities

### New Capabilities

- `cli-bundles`: building and checking a bundle locally (`init`, `add-patch`, `add-openspec`, `refs`, `check`, `pack`).
- `cli-server`: login, publishing, reading and answering feedback (`login`, `logout`, `publish`, `pull`, `status`,
  `comments`, `address`, `reply`, `resolve`, `reopen`, `open`, `self-update`).

### Modified Capabilities

None.

## Impact

- New `packages/cli`. Uses `@changebook/format` (schemas, parsers, checks, index, archive, contract).
- Dependencies (to approve): `commander` (as origami, pinned 15.0.0). Git is run as a program (`git`), not as a
  library. Hidden passphrase input is our own small prompt on `node:readline` (as origami's `prompts.ts`).
- Product repositories get a `.changebook/` folder, kept out of git through `.git/info/exclude`.
- `plugin/bin/changebook` is a committed build output, checked against a fresh build by a spec.
