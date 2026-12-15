# Tasks

Builds on the open changes as built (`add-bundle-format`, `add-api`, `add-web`, `add-cli`, `add-plan-phase`). It is
archived after them: its MODIFIED deltas need their specs in `openspec/specs/`.

**Decided with the owner**: very large changes are the rare case, so the app has to hold up under them, not be fast;
A (server) and B (web) in one change; the Changes tab keeps its stacked collapsibles; the first 50 files start open;
no virtual scrolling; the limits stay.

**Order and dependencies.**

| Package  | Depends on | Files it touches                                                                                                                                                                                                                                                                       |
| -------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 spike  | —          | none merged; writes its answer into `design.md` D8                                                                                                                                                                                                                                     |
| 2 format | —          | `packages/format/src/index/{build,resolve,types}.ts`, `index/file-parts.ts` (new), `anchors/anchor.ts`, `compare/compare.ts`, `checks/content.ts`, `contract/bundles.ts`, `testing/*`, `index.ts`, `README.md`, their specs                                                            |
| 3 api    | 2          | `apps/api/src/app/bundles/{store,versions.controller}.ts`, `comments/{placement,comments.service,bundle-access}.ts`, `reviews/reviews.service.ts`, `meta/*`, their specs                                                                                                               |
| 4 cli    | 2          | `packages/cli/src/commands/{comments,refs,check}.ts`, `lib/places.ts`, `testing/fake-server.spec-support.ts`, `plugin/bin/changebook`                                                                                                                                                  |
| 5 web    | 1, 2       | `apps/web/src/app/data/{version.store,file-parts.store,references,threads.store}.ts`, `features/code/*`, `shared/diff/*`, `shared/walk/*`, `shared/pane/target-text.component.ts`, `shared/comments/{labels,page-marks}.ts`, `features/{change,feedback,walkthrough}/*`, `data/mock/*` |
| 6 checks | 3, 4, 5    | `scripts/make-large-bundle.mjs` (new), `apps/e2e/src/*`, `apps/image` smoke check, `docs/backlog.md`                                                                                                                                                                                   |

1 and 2 can start together. 3, 4 and 5 run in parallel once 2 is merged (5 also waits for 1's answer); their files do
not overlap.

## 1. Spike: content-visibility and the comment layer (D8)

- [x] 1.1 In a throwaway worktree, make a change of about 500 touched files with the CLI (`init`, `add-patch` on a
      generated repository) and serve it with `npx nx serve api` and `npx nx serve web`. Verify: the Changes tab opens
      it.
- [x] 1.2 Add `content-visibility: auto; contain-intrinsic-size: auto 600px` to the file bodies. Check the pins of
      threads on files far below the viewport, revealing such a thread, a text selection across a body's edge, and
      the browser's find. Measure each view's row height (unified, split, whole file). Verify: D8 in `design.md`
      states what works, what moves (where the property goes, when marks are measured), and the row heights, replacing
      the first open question.

## 2. format: skeleton, locate and read, placement and compare over parts

- [x] 2.1 `index/types.ts`: `VersionIndex` (`INDEX_VERSION` 4) with `files: FileSummary[]` and
      `contextFiles`, non-file targets only; `FileParts`. `index/build.ts`: `indexBundle` answers
      `{ index, parts }`, the summaries (hunks with rows, runs, rows, line counts, SHA-256 of the final content, byte
      range of each `diff --git` section). Verify: build specs over the examples and the patch fixtures, each summary
      equal to one derived from a full parse, and `changes.patch` sliced at every range parses to the same file.
- [x] 2.2 `index/resolve.ts`: `locateReference` from the skeleton; `textOf` over `FileParts`, `not-loaded` when a
      file is missing; `targetsOf(index)` for listing. Verify: the existing resolve specs run against `locate` (same
      reasons and suggestions) and `textOf` (same texts), and a `not-loaded` spec.
- [x] 2.3 `backlinksOf` and the back-links of the build read hunk ranges and runs from the summaries. Verify: the
      back-link specs, including "Back-links of a diff line", pass unchanged.
- [x] 2.4 `anchors/anchor.ts`: `PlaceSource = VersionIndex & { parts }`; `followFile` from the summaries;
      `placeFile` and `placeLines` read through `textOf`; a helper answers which files a step needs (D4). Verify: the
      anchor specs pass, and a spec shows that placing a walkthrough anchor reads no file.
- [x] 2.5 `compare/compare.ts`: status from the hashes, contents read only for files whose hashes differ (D5).
      Verify: the compare specs pass, and a spec with 200 files of which 3 differ counts 6 content reads.
- [x] 2.6 `checks/content.ts` and the other index readers move to `{ index, parts }`. `contract/bundles.ts`: the
      version answer carries `VersionIndex`; a file diff answer `{ path, diff }`; the route in `apiPaths`. Verify:
      `npx nx test format`, `typecheck`, `lint`, `src/browser.spec.ts` green; `README.md` describes the skeleton.
- [x] 2.7 `testing/`: a helper that generates a large bundle (n files, m lines each) in memory. Verify: a spec indexes
      2 000 files and checks that the stored skeleton is under a tenth of `changes.patch` ("A large change stays
      small").

## 3. api: skeletons, the diff route, placement and compare by file

- [x] 3.1 `bundles/store.ts`: `versionIndex` answers the skeleton through an LRU of 32 behind the in-flight sharing;
      `fileParts(id, n)` reads a diff by byte range and contents from the folder; publishing writes the skeleton and
      drops the file map. Verify: store specs for the cache's bound, a rebuild of an index of version 3, and a parts
      read.
- [x] 3.2 `versions.controller.ts`: `GET versions/:n/diff/*` (path looked up in the summaries, 404 otherwise, the
      immutable cache header); `versions/:n` answers the skeleton. Verify: specs for "The diff of a file", "A file the
      version does not touch" and "A version without its file texts".
- [x] 3.3 `comments/placement.ts` and `comments.service.ts`: each step loads the files D4 names, then places;
      `reviews.service.ts` and `bundle-access.ts` take the skeleton. Verify: the placement specs pass, and a spec over
      a generated change shows that placing a line anchor through 5 versions reads that file only.
- [x] 3.4 `compare` passes a parts source over both folders. Verify: spec "Comparing two large versions".
- [x] 3.5 `GET /api/meta` names the index version the server answers. Verify: meta spec.
- [x] 3.6 A spec publishes a generated change of 2 000 files, makes threads in version 1, publishes 4 more versions
      and lists the threads, with `--max-old-space-size=384`. Verify: it passes within the heap ("Threads on a long
      change").

## 4. cli: the served skeleton

- [x] 4.1 `commands/comments.ts` and `lib/places.ts` label places with `locateReference` over the served skeleton;
      `refs` and `check` use `{ index, parts }` from the folder. Verify: the CLI specs pass against the fake server
      serving skeletons.
- [x] 4.2 Against a server whose `/api/meta` names another index version, `changebook comments` says to update the
      plugin instead of a schema error. Verify: a CLI spec.
- [x] 4.3 `npx nx build cli` rebuilds `plugin/bin/changebook`. Verify: `src/build.spec.ts` and the bundled CLI's
      `check` on the examples.

## 5. web: summaries, a file cache, deferred bodies

- [x] 5.1 `data/version.store.ts` holds the skeleton; a new `data/file-parts.store.ts` loads, deduplicates and caches
      a file's diff and contents per version (`parts` for `textOf`). The mock API serves the diff route. Verify: store
      specs for one fetch per file and a cache per version.
- [x] 5.2 The skeleton-only views (`change-view`, `walkthrough-tab`, `feedback-groups`, `shared/comments/labels.ts`,
      `data/references.ts`, `threads.store.ts` `openDecisions`) read summaries and `locateReference`. Verify: their
      specs pass on skeleton fixtures.
- [x] 5.3 The one-file views (`ref-preview`, `target-text`, `diff-pane`, `code-pane`, `diff-marks`) load their file
      through the store and show a loading line until it arrives. Verify: component specs for loading, loaded and a
      failed load.
- [x] 5.4 `features/code/changes.ts`: `OPEN_FILES` 50, collapsing from the summary's `rows`. `file-diff` renders its
      header from the summary and its body in `@defer (on viewport; prefetch on idle)` with a `when` trigger, a
      placeholder of the estimated height, `content-visibility` as the spike decided. Verify: specs for "The
      fifty-first file", "Opening a collapsed file" (one fetch, none for its neighbours) and a body that keeps its
      expanded context after scrolling away.
- [ ] 5.5 Going to a file or line (tree, line reference, back-link, thread reveal) loads, renders, then scrolls (D7).
      Verify: specs for "From the tree to a distant file" and "Revealing a thread on a line".
- [ ] 5.6 Verify the look against `docs/design/DESIGN.md` (collapsed header with counts, the loading placeholder) on a
      phone and a wide screen with the generated change. Verify: screenshots in the change's changebook.

## 6. Integration checks

- [ ] 6.1 `scripts/make-large-bundle.mjs` makes a change of about 2 000 files in a throwaway repository. The e2e
      check publishes it, opens the Changes tab, opens the 1 500th file from the tree, comments on a line, publishes
      a second version and sees the thread placed. Verify: `npm run e2e` green.
- [ ] 6.2 The image's smoke check publishes the large change into the 512 MB container (384 MB heap) and reads a
      version, its threads and a comparison. Verify: `npx nx docker-build image` and its smoke check green.
- [ ] 6.3 `docs/backlog.md`: the entry "A leaner version index" leaves (the entry "The store in SQLite, with file
      contents shared across versions" stays). Verify: the file reads so.
- [ ] 6.4 `npm run build`, `npm test`, `npm run typecheck`, `npm run lint`,
      `npx -y @fission-ai/openspec validate --all`. Verify: all green.

## Workflow follow-up

- Publish the plan as v1 of this change's changebook for the owner's review before package 2 starts; the build
  follows as the next version.
- Archive after `add-bundle-format`, `add-api`, `add-web`, `add-cli` and `add-plan-phase`.
