# Proposal: the server

## Why

Bundles need one place where every version of every change is kept, where the owner reads them and comments, and
where the coding agents publish updates and pick up the feedback. The server is that place: a small backend on the
owner's LAN that holds the bundles on disk, guards them with the one shared passphrase, places comments across
versions, and tells the web and the agents when something happens.

## What Changes

- **`apps/api`**: NestJS on Fastify, as origami's `web-api`, one process, data in one folder (`CHANGEBOOK_DATA`,
  `/data` in the image).
- **Auth with one passphrase**: the web logs in with it and gets a session cookie; an agent exchanges it once for a
  named bearer token (`changebook login`). Login is rate-limited; changing the passphrase ends every session and
  token. Tokens and sessions are stored only as hashes.
- **Bundles and versions**: `POST /api/bundles/:id/versions` takes a bundle's `.tar.gz`, reads it with the format
  library's limits, checks it, and stores it as the next immutable version (the version number in `bundle.json`
  must be the next one). Lists, details, the index of a version, its raw files, its archive, and the comparison of
  two versions are served for the web and the CLI.
- **Status of a change**: `draft`, `in-review`, `changes-requested`, `approved`, `merged`, `closed`, moved by
  publishing, by the owner's reviews and by explicit changes.
- **Comments and reviews**: threads anchored to a version and a target (the format's anchors), replies, resolve and
  reopen; the owner's comments are drafts until sent as one **review** with a verdict (request changes, approve,
  comment). A new version can answer comments (`addresses` in `bundle.json`): their replies and resolutions are
  recorded with the version, atomically. Threads are placed into every later version (same, moved, changed,
  outdated).
- **Events**: a server-sent event stream for the web, and a long-poll for agents that wait for the next review.
- **Serving the web**: the built Angular files at `/`. (The CLI ships in the agent plugin, not from the server.)
- **Deleting a change** as a whole, after a confirmation in the web.
- **The web's comments are signed "Owner"** (fixed for now); agents' comments carry their token's name.

## Capabilities

### New Capabilities

- `api-auth`: the passphrase, sessions, agent tokens, rate limits, CSRF protection.
- `api-bundles`: publishing versions, reading bundles and versions, status, comparison, events, size limits.
- `api-comments`: threads, drafts, reviews, replies, resolutions, placement across versions, waiting for reviews.

### Modified Capabilities

None.

## Impact

- New `apps/api`. Uses `@changebook/format` (schemas, archive, checks, index, anchors, comparison, contract).
- Dependencies (to approve): `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-fastify`, `reflect-metadata`,
  `rxjs` (NestJS's own), pinned to origami's versions. No database, no multipart or static-file plugin.
- The route table and bodies in this design are the contract `add-cli` and `add-web` build against; their schemas
  live in `@changebook/format/contract` (built by `add-bundle-format` task 4.4).
