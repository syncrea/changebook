# Tasks

Needs `add-bundle-format` merged (the format library and its contract). Groups 1–2 first; 3, 4 and 5 can then run in
parallel; 6 last.

## 1. The app

- [x] 1.1 `apps/api` in the shape of origami's `web-api` (package.json with the pinned NestJS packages, `build-tsc` + esbuild `build`, `serve` with `node --watch`, vitest), `createApp({ dataDir, passphrase, … })` for specs,
      `main.ts` with the shutdown handling of origami, `lib/env.ts` reading every `CHANGEBOOK_*` variable with zod
      (data dir, passphrase or its file, trust proxy, host (127.0.0.1 by default, 0.0.0.0 in the image) and port, web dir, lower limits).
- [x] 1.2 `lib/files.ts`: atomic writes (temp + rename), `appendLine` with fsync, a per-key in-memory mutex.
- [x] 1.3 `test-app.spec-support.ts`: a backend in a temp data folder with a known passphrase, a logged-in session
      and a token, and helpers that publish the example bundles.

## 2. Auth (D5)

- [x] 2.1 `auth/`: passphrase loading and checks, scrypt compare, credentials in `auth.json` (hash, kind, name,
      times, fingerprint), the guard for cookie and bearer, the CSRF rule, the session cookie (origami's
      `cookies.ts` shape), the rate limiter. Routes `session` and `tokens`.
- [x] 2.2 Specs: every scenario of `api-auth`.

## 3. Bundles and versions (D1, D2, D4, D7)

- [x] 3.1 `bundles/store.ts`: layout of D1, the log's events and their fold, start-up recovery (D2 step 5), the index
      cache (`versions/<n>.index.json`, rebuilt when the format's indexer version changes).
- [x] 3.2 `bundles/publish.ts`: D2 steps 1–4 with the format's `readArchive` and `checkBundle`; the route with a raw
      `application/gzip` body parser and the compressed limit.
- [x] 3.3 Routes: list (filters), details, version, files (by exact path, D7 headers), archive, compare, status
      (D4 transitions).
- [x] 3.4 Specs: every scenario of `api-bundles` (except events and serving), including the crash between rename
      and log line, and a start with 1 000 generated small bundles under a time budget.

## 4. Comments and reviews (D6)

- [x] 4.1 `comments/`: threads from the log, drafts per session, create with server-side snapshot, edit and delete
      of drafts, replies, resolve, reopen, addresses from a published version, placement along the version chain
      with a cache.
- [x] 4.2 `reviews/`: rounds, verdicts, the long-poll wait.
- [x] 4.3 Specs: every scenario of `api-comments`.
- [x] 4.4 Deleting a change (D11): the route with its confirm, the move to `deleted/`, removal after 30 days at
      start, the event; specs for the `api-bundles` deletion scenarios.

## 5. Events and serving (D8, D9)

- [x] 5.1 `events/`: the emitter, `GET /api/events` with keep-alives and the per-address cap.
- [x] 5.2 `static/`: the web's files and fallback with the page's headers; `GET /api/meta`.
- [x] 5.3 Specs: the events and serving scenarios of `api-bundles`; the CSP header on `index.html`.

## 6. Wrap-up

- [ ] 6.1 `apps/api/README.md`: the environment variables, the data layout, how to back it up (copy the folder
      while stopped, or any time: versions are immutable and the log is append-only).
- [ ] 6.2 Build, test, typecheck, lint green; `npx nx serve api` works with `tmp/data`.
