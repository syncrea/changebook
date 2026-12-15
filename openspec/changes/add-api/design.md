# Design: the server

## Context

Built on `add-bundle-format`: the library reads archives with limits, checks bundles, indexes them, places anchors
and compares versions; this app adds storage, auth, HTTP and events. The model is origami's `apps/web-api` (NestJS
12 on Fastify, esbuild bundle, `createApp` for specs, a session cookie `__Host-…`, HttpOnly, SameSite=Strict), much
smaller: one owner, a handful of agents, hundreds of bundles, not millions.

## Goals / Non-Goals

**Goals:** the API is the one contract for the CLI and the web; nothing an agent uploads can escape its folder or
take the server down; versions never change once published; comments keep their place across versions where they
can; a restart or a crash never loses a published version.

**Non-Goals:** user accounts and roles, notifications by mail or chat, integration with GitHub, deleting single versions
(a whole bundle can be deleted, D11), horizontal scaling (one process).

## Decisions

### D1 Storage: files for versions, one append-only JSON-lines log per bundle

```
$CHANGEBOOK_DATA/
  auth.json                         hashed sessions and tokens (0600, atomic writes)
  bundles/<id>/
    versions/<n>/                   the unpacked bundle, never changed after its rename into place
    versions/<n>.tar.gz             the archive as uploaded (served for download and `changebook pull`)
    versions/<n>.meta.json          publishedAt, sha256, size, publisher (token name), warnings
    versions/<n>.index.json         the format's index of the version (derived; rebuilt when the indexer changes)
    log.jsonl                       every change that is not a version: status, comments, replies, reviews
```

`log.jsonl` holds events (`status`, `comment`, `comment-edited`, `draft-deleted`, `reply`, `resolved`, `reopened`,
`review`, `version-published`), each with an id, a time and its author; the state of a bundle is the fold of its
log, kept in memory and rebuilt at start. Writes append one line under a per-bundle lock (one process, an in-memory
mutex), flushed before the answer.

_Why not SQLite_: `node:sqlite` would add no dependency, but in Node 24 it is still marked experimental (warnings on
start, a changing API); the data is small and per bundle; a bundle's folder stays self-contained (copy it to move or
back it up, read it with `cat`); the audit of who did what comes for free. If queries across bundles become slow
(they are in-memory folds), SQLite can replace the log later behind the same service.

### D2 Publishing is all-or-nothing

1. The body streams to a temporary file in `$CHANGEBOOK_DATA/tmp/` with the compressed limit (413 beyond it).
2. `readArchive` (limits of the format) gives the file map; `checkBundle` must answer no error (400
   `invalid-bundle` with the findings otherwise); `id` in `bundle.json` must equal the path's id (400 `id-mismatch`).
3. Under the bundle's lock: `version` must be the last version + 1, 1 for a new id (409 `version-conflict` with
   `{ latest }`); the change must not be `merged` or `closed` (409 `bundle-closed`); every comment in `addresses`
   must exist on this bundle and be open (422 `unknown-comment` / `comment-not-open`).
4. The files are written to `versions/.tmp-<random>/` and renamed to `versions/<n>/` (the commit point), then the
   archive, meta and index are written, then one `version-published` line is appended that carries the status and
   the addresses' replies and resolutions.
5. At start, a version folder without its `version-published` line gets it appended from its `bundle.json` (a crash
   between 4's rename and the append); leftover `.tmp-*` folders are removed.

### D3 The routes (the contract)

All under `/api`, JSON unless said otherwise, errors as `{ code, message, details? }`; every `code` the API answers is
in the contract's `API_ERROR_CODES`, and 400 `invalid-bundle` carries `details: { findings: Finding[] }`. Every route
but `health`, `meta` (the CLI checks the API version before it has a token; it names only versions, formats and
limits), `POST /session` and `POST /tokens` needs a session cookie or a bearer token. The bodies' zod schemas live in
`@changebook/format/contract`.

| Method and path                                 | Takes                                                                       | Answers                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `GET /api/health`                               |                                                                             | `{ ok: true }`                                                  |
| `POST /api/session`                             | `{ passphrase }`                                                            | 204 + cookie; 401 `wrong-passphrase`; 429 `rate-limited`        |
| `GET /api/session`                              |                                                                             | `{ kind: 'session' \| 'token', name }`                          |
| `DELETE /api/session`                           |                                                                             | 204, cookie cleared; a token caller revokes its own token       |
| `POST /api/tokens`                              | `{ passphrase, name }`                                                      | 201 `{ id, name, token, createdAt }` (token shown once)         |
| `GET /api/tokens`                               |                                                                             | `{ tokens: [{ id, name, createdAt, lastUsedAt }] }`             |
| `DELETE /api/tokens/:tokenId`                   |                                                                             | 204                                                             |
| `GET /api/meta`                                 |                                                                             | `{ serverVersion, apiVersion: 1, formats: [1], limits }`        |
| `GET /api/bundles?status=&repo=&q=`             | `status`: `open` (default: all but merged and closed), `all`, or one status | `{ bundles: BundleSummary[] }`                                  |
| `GET /api/bundles/:id`                          |                                                                             | `BundleDetail`                                                  |
| `POST /api/bundles/:id/versions`                | body `application/gzip` (the archive)                                       | 201 `{ id, version, url, warnings }`; 400, 409, 413, 415, 422   |
| `GET /api/bundles/:id/versions/:n`              |                                                                             | `{ bundle, index, meta }`                                       |
| `GET /api/bundles/:id/versions/:n/files/*`      |                                                                             | the raw file (D7)                                               |
| `GET /api/bundles/:id/versions/:n/archive`      |                                                                             | `application/gzip`, attachment                                  |
| `GET /api/bundles/:id/compare?from=&to=`        |                                                                             | the format's comparison                                         |
| `PATCH /api/bundles/:id`                        | `{ status: 'draft' \| 'in-review' \| 'merged' \| 'closed' }`                | `BundleDetail`; 409 `bad-transition`                            |
| `DELETE /api/bundles/:id`                       | `?confirm=<id>` (must repeat the id)                                        | 204; 400 `confirm-mismatch` (D11)                               |
| `GET /api/bundles/:id/comments?version=&state=` | `state`: `open`, `resolved`, `all` (default)                                | `{ threads: Thread[] }`, placed into `version` (default latest) |
| `POST /api/bundles/:id/comments`                | `{ version, target, quote?, body, draft? }`                                 | 201 `Thread`; 422 `unresolved-reference`                        |
| `PATCH /api/bundles/:id/comments/:cid`          | `{ body }` (own drafts only)                                                | `Thread`                                                        |
| `DELETE /api/bundles/:id/comments/:cid`         | (own drafts only)                                                           | 204                                                             |
| `POST /api/bundles/:id/comments/:cid/replies`   | `{ body }`                                                                  | `Thread`                                                        |
| `POST /api/bundles/:id/comments/:cid/resolve`   | `{ reply? }`                                                                | `Thread`                                                        |
| `POST /api/bundles/:id/comments/:cid/reopen`    | `{ reply? }`                                                                | `Thread`                                                        |
| `POST /api/bundles/:id/reviews`                 | `{ version, verdict: 'request-changes' \| 'approve' \| 'comment', body? }`  | 201 `Review`                                                    |
| `GET /api/bundles/:id/reviews?after=&wait=`     | `wait`: seconds, at most 120                                                | `{ reviews: Review[] }` (after round `after`); 204 at timeout   |
| `GET /api/events`                               |                                                                             | `text/event-stream` (D8)                                        |

Outside `/api`: only the web's files (D9). The CLI is not served: it ships inside the agent plugin (`add-cli` D1),
and `apiVersion` in `/api/meta` is what it checks itself against.

Shapes (abridged; the zod schemas are authoritative):

```ts
interface BundleSummary {
  id;
  title;
  summary;
  repo: { name; branch? };
  status: Status;
  latestVersion;
  author;
  createdAt;
  updatedAt;
  openThreads;
  approvedVersion?;
}
interface BundleDetail extends BundleSummary {
  versions: VersionInfo[];
  reviews: Review[];
}
interface VersionInfo {
  version;
  publishedAt;
  publisher;
  title;
  versionNote?;
  addresses: string[];
  base;
  head;
  files: number;
  additions;
  deletions;
  warnings: number;
}
interface Thread {
  id;
  anchor: Anchor;
  author: Author;
  body;
  createdAt;
  draft: boolean;
  state: 'open' | 'resolved';
  resolvedIn?: number;
  review?: number;
  replies: Reply[];
  placement: {
    version;
    result: 'same' | 'moved' | 'changed' | 'outdated';
    target?;
  };
}
interface Reply {
  id;
  author: Author;
  body;
  createdAt;
  kind: 'reply' | 'resolved' | 'reopened';
  version?;
}
interface Review {
  round;
  version;
  verdict;
  body?;
  author: Author;
  createdAt;
  threads: string[];
}
interface Author {
  name;
  kind: 'person' | 'agent';
}
```

### D4 Status of a change

| Event                             | New status                                           |
| --------------------------------- | ---------------------------------------------------- |
| version 1 published               | its `bundle.json` `status` (`draft` or `in-review`)  |
| a later version published         | the same; refused while `merged` or `closed`         |
| review `request-changes`          | `changes-requested`                                  |
| review `approve`                  | `approved`, `approvedVersion` = the review's version |
| review `comment`                  | unchanged                                            |
| `PATCH` to `merged` or `closed`   | that status (from any status)                        |
| `PATCH` to `in-review` or `draft` | that status (reopens a merged or closed one)         |

Approval belongs to a version: a later version moves the change back to `draft` or `in-review`, and the web still
shows "v2 approved".

### D5 Auth: one passphrase, hashed tokens

- The passphrase comes from `CHANGEBOOK_PASSPHRASE` or `CHANGEBOOK_PASSPHRASE_FILE` (a Docker secret); under 12
  characters the server refuses to start. It is never written anywhere. At start the server derives
  `scrypt(passphrase, salt)` with a random salt kept in memory; a login derives the same from the input and compares
  with `timingSafeEqual`.
- A session (web) and an agent token are both 32 random bytes, encoded base64url with a prefix (`cbs_`, `cbt_`), and
  stored only as their SHA-256 in `auth.json` with kind, name, times and a **fingerprint** of the passphrase
  (HMAC-SHA-256 of a fixed text under the passphrase). A credential whose fingerprint differs from the current one
  is invalid: changing the passphrase ends every session and token.
- Sessions last 30 days after their last use (`lastUsedAt` written at most hourly); tokens until revoked.
- The cookie: `__Host-changebook_session` over HTTPS (behind Caddy), `changebook_session` over plain HTTP in
  development; HttpOnly, SameSite=Strict, Path=/. Behind a proxy (`CHANGEBOOK_TRUST_PROXY=1`), the scheme and the
  client's address come from `X-Forwarded-Proto` and the last `X-Forwarded-For` hop.
- **CSRF**: a request with a cookie and a method other than GET/HEAD must carry `X-Changebook: 1` and an `Origin`
  equal to the server's own (403 `csrf` otherwise). Bearer requests need neither.
- **Rate limit** of `POST /session` and `POST /tokens`: per client address 5 wrong passphrases in 15 minutes, then
  429 with `Retry-After`; over all addresses 50 an hour, then 429 for everyone for 15 minutes; each wrong passphrase
  answers after 500 ms. Counters in memory (a restart resets them; acceptable on a LAN).
- The author of a comment is the credential's name and kind: a session is the `person` named **Owner** (fixed for
  now; the web asks no name), a token an `agent` (its name).

### D6 Comments, drafts and reviews

- A person's comment is a **draft** by default: visible only to its session, editable and deletable. `POST
/reviews` turns all drafts of that session on that bundle into one review round (numbered from 1) with a verdict
  and an optional overall text, and applies D4. An agent's comment (and a person's with `draft: false`) is
  published at once.
- Replies, resolve and reopen are immediate and open to every caller; resolving with `reply` adds the reply first.
- A version's `addresses` reply to and resolve each named thread with `resolvedIn` = that version, in the same log
  line as the version.
- Creating a comment checks the target against the version's index and stores the anchor with the snapshot taken by
  the server (`snapshotOf`); the client's idea of the text is not trusted.
- Placement: a thread's anchor is placed into the requested version with `placeAnchor` along the chain of versions
  (each step from v to v+1, so moves accumulate), cached in memory per thread and version.
- Bodies are Markdown up to 20 000 characters, rendered by the web with the same sanitizing as the walkthrough.
- `GET /reviews?after=<round>&wait=<s>` answers at once when there are rounds after `after`, else holds the request
  until one is sent or the time is up (204). That is how `changebook comments --wait` waits for feedback.

### D7 Serving a bundle's files safely

`GET …/files/<path>` serves only paths that exist in that version's folder (looked up in the version's file list,
never joined from the URL onto the disk). Text files answer `text/plain; charset=utf-8`; assets their image type
(checked when published). Every answer carries `X-Content-Type-Options: nosniff`,
`Content-Security-Policy: default-src 'none'; sandbox`, `Cache-Control: private, max-age=31536000, immutable`
(versions never change).

### D8 Events

`GET /api/events` is a server-sent event stream (`retry: 3000`, a comment line every 25 s): `bundle-created`, `bundle-deleted`,
`version-published` `{ id, version }`, `status-changed` `{ id, status }`, `thread-changed` `{ id, threadId }`,
`review-submitted` `{ id, round }`. Only ids travel; the web fetches what it shows. Drafts are not announced
(they are private to a session). The emitter is an in-process `EventEmitter` (origami's `lib/emitter.ts` shape).

### D9 The web is served by the same process

The image puts the Angular build into `CHANGEBOOK_WEB_DIR`. A small
handler (no static-file plugin) serves files of that folder by exact name (hashed assets `immutable`, `index.html`
`no-cache`), falls back to `index.html` for any other GET outside `/api`, and sets the page's headers:
`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'
blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` (inline styles because
Mermaid writes them; `base-uri 'self'` because the page's `<base href="/">` resolves its scripts on deep links), `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`. Compression is Caddy's
job (`encode zstd gzip`).

### D10 Limits of requests

JSON bodies up to 1 MiB; the archive up to the format's compressed limit (the server's `CHANGEBOOK_MAX_ARCHIVE_MB`
may lower it); 20 open event streams per address; reading an archive streams with the format's limits, so a hostile archive costs at most its limits in memory and time.

### D11 Deleting a change

`DELETE /api/bundles/:id?confirm=<id>` removes a whole change (every version, its log, its threads); the web asks
for it with a confirmation dialog (`add-web`), and the repeated id in the query guards against a slip of a script.
Under the bundle's lock the folder is renamed to `$CHANGEBOOK_DATA/deleted/<id>-<time>/` (so a mistake can be undone
by hand from the server) and removed for good at the first start 30 days later; the id is free again at once.
A `bundle-deleted` `{ id }` event is sent. There is no deletion of single versions or threads (versions are
immutable; a thread is resolved instead).

## Risks / Trade-offs

- **In-memory folds** of every log at start → fine for thousands of bundles (each log is small); measured once
  with 1 000 generated bundles in a spec of the start time.
- **One shared passphrase** means anyone with it is the owner → it is a LAN tool; tokens are named and revocable,
  and changing the passphrase ends everything.
- **Drafts tied to a session** are lost when the session ends → the web warns before logout with pending drafts.

## Decided with the owner

1. **Review rounds** (D6): a person's comments are drafts until "Send feedback"; agents wait for sent rounds.
2. **Agents resolve** the threads a new version addresses (D6); the owner can reopen them.
3. **Statuses** as in D4: `draft`, `in-review`, `changes-requested`, `approved`, `merged`, `closed`.
4. **Deleting** a whole change from the web, after a confirmation (D11).
5. **The web's author is "Owner"** for now (D5); the login asks only the passphrase.
