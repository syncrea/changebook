# Proposal: a lean version index

## Why

The stored index of `add-plan-phase` v3 (151 touched files, +11k lines) is 33 MB of JSON and about 170 MB once parsed.
Placing comment threads loads it whole, and on 2026-12-15 that crashed the server (Node's default heap of 256 MB in the
512 MB container). The hotfix (`5507470`: requests that need the same index share one read; `5799136`: a 384 MB heap)
only buys headroom.

Most of the 33 MB is the same text several times. Every diff, hunk and changed run of a file is a target whose `text`
repeats the diff, and every `code:` target repeats the whole file. Nothing reads that stored text: the web resolves
references itself from `patch` and `contents`, and placement resolves file and line anchors when it needs them. Even
so, the web downloads the whole index each time it opens a version, the Changes tab renders every file's diff, and
placing a thread through dozens of versions parses each version's whole index in turn.

A very large change, or the whole build of an app, will be rare. It still must not bring the server down or freeze
the page. This change makes the cost of a version grow with what is looked at, not with the size of the change.

## What Changes

- **A skeleton index** (D1): the stored and served index keeps the walkthrough, the OpenSpec change, the
  references made, the back-links and the targets that are not files (with their text). In place of the parsed patch
  and the file contents it holds one **summary per touched file**: path, status, rename, binary or omitted, added and
  deleted counts, its hunk headers, the number of rows its diff shows, the line counts of its contents, and its byte
  range in `changes.patch`. Diff, hunk, run and `code:` targets are derived from the summaries when they are needed,
  not stored. `INDEX_VERSION` becomes 4. Stored indexes rebuild themselves on their next read, as they do today.
  **BREAKING** for the API contract: `GET /api/bundles/:id/versions/:n` answers the skeleton, not the full index.
- **The parts of one file, on demand** (D2, D3): a new route answers one touched file's diff, read from its byte range
  in `changes.patch`. Its contents keep coming from `versions/:n/files/*`. Resolution splits into locating a
  reference (the skeleton is enough: does it resolve, its kind, label, path and lines) and reading its text (needs
  that file's parts).
- **Placement reads only what it needs** (D4): an anchor on a file or on lines reads that file's diff and contents in
  the two versions of each step. The other anchors use the skeleton. The server keeps recently used skeletons in a
  bounded cache, so placing a thread across 40 versions does not parse 40 whole indexes.
- **The Changes tab loads as you read** (D6): it keeps its stacked, collapsible files. The **first 50** start
  open (20 today), as long as they are not large diffs. Open bodies render when they come near the viewport
  (`@defer (on viewport)`), with a placeholder of their computed height. The browser skips painting bodies off
  screen (`content-visibility: auto`) and remembers their real height. A closed file shows only its summary and
  loads its diff when it is opened. Jumping to a file or revealing a comment's line renders the file before
  scrolling. No virtual scrolling.
- **The rest of the web resolves over a file cache** (D7): views that need only the file list (counts, file order,
  labels, "does this reference resolve") read the skeleton. Previews, the diff and code panes and target texts
  read through a per-version cache of file parts, which shows a short loading state while a file arrives.
- **A spike comes first** (D8): `content-visibility: auto` must not break the comment layer, which measures marks
  and pins (`page-marks.ts`) inside diff bodies. A spike on today's Changes tab settles that before the tab is
  rebuilt.
- **The limits stay** (D9): 2 000 touched files, 25 MiB compressed, 100 MiB unpacked. A change past them is refused
  by `changebook check` with a clear message.

## Capabilities

### New Capabilities

None. Every part changes a capability of the open changes.

### Modified Capabilities

- `bundle-references` (`add-bundle-format`): the index keeps file summaries in place of file texts; a reference is
  located from the index, and its text read from the file's parts.
- `api-bundles` (`add-api`): a version answers its skeleton index; one file's diff has a route of its own; reading
  and placing stay within a bounded memory whatever the size of the change.
- `web-change-view` (`add-web`): the first 50 files open, the others summarized and loaded when opened; diff bodies
  render near the viewport; previews and panes load the file they show.

## Impact

- `packages/format`: `src/index/{build,resolve,types}.ts` (skeleton, file summaries, `INDEX_VERSION` 4, locate and
  read split), a new `src/index/file-parts.ts` (a file's diff from its byte range), `src/anchors/anchor.ts`
  (placement over a file loader), `src/compare/compare.ts`, `src/checks/content.ts`, `src/contract/bundles.ts`
  (the version answer, the file diff answer), `src/testing/`.
- `packages/cli`: `commands/refs.ts` and `check.ts` keep the full, local index (they read the folder).
  `commands/comments.ts` reads the served index to label a thread's place, and now reads the skeleton. The bundled
  CLI is rebuilt.
- `apps/api`: `bundles/store.ts` (skeleton cache, file parts), `bundles/versions.controller.ts` (the file diff
  route), `comments/{placement,comments.service,bundle-access}.ts`, `reviews/reviews.service.ts`.
- `apps/web`: `data/version.store.ts` and a new file-parts store; `features/code/{changes,changes-tab,file-diff}*`;
  `shared/diff/*`, `shared/walk/{ref-preview,walk-pane}*`, `shared/pane/target-text.component.ts`,
  `shared/comments/labels.ts`, `data/references.ts`, `features/{change,feedback,walkthrough}/*`, `data/mock/*`.
- `apps/e2e`: a large generated change (about 2 000 files) opens, scrolls and takes a comment within the image's heap.
- Dependencies: none. `@defer` and `content-visibility` are in Angular and the browsers already.
- Compare (D5): `compareVersions` takes file summaries (with a hash of each file's final content) and reads the contents
  of only the files whose hashes differ, one at a time.
- Compatibility: the web and the server change together (one image). A CLI from before this change refuses the new
  index in `changebook comments` (its schema checks the index version); the plugin's CLI must be updated with the
  server. Publish and pull do not change.
