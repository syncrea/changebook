# Design: a lean version index

## Context

How it works today (main at `ff36468`), as far as this change touches it:

- **`indexBundle(files)`** (`packages/format/src/index/build.ts`) answers one `BundleIndex`: `bundle`, the parsed
  `patch`, `walkthrough`, `openspec`, `contents` (every text under `files/`), `context`, `assets`, `targets`, `refs`,
  `backlinks`. For each touched file it makes a target for the file's diff, each hunk, each run of changed lines and
  its `code:` content (`fileTargetRefs`). `resolveReference` (`index/resolve.ts`) gives each target its `text`: the
  whole diff, each hunk again, the run's lines again, the whole file again. In `add-plan-phase` v3 that is 21 MB of
  the 33 MB index; `patch` is 6.6 MB, `contents` 5 MB.
- **The API** (`apps/api/src/app/bundles/store.ts`) stores the index as `<n>.index.json`, rebuilds it when
  `indexVersion` differs, and keeps none in memory. Requests that need the same one at the same time share one read
  (`5507470`). `GET versions/:n` answers it whole (`versions.controller.ts`); `versions/:n/files/*` serves any file
  of the version raw.
- **Placing** (`anchors/anchor.ts` `placeAnchor`, chained in `comments/placement.ts` with a memo per step) takes two
  whole indexes per step. File and line anchors (`placeFile`, `placeLines`) resolve their target when they need it
  and never read `targets`. `targets[].text` is read only to find equal text among walkthrough, spec, OpenSpec and
  item targets (`findEqual`, `findEqualAnyKind`, `placeItem`), which are small.
- **Compare** (`compare/compare.ts`) reads `patch` and `contents` of both versions and line-diffs every file's final
  content.
- **The web** (`data/version.store.ts`) holds the whole index. It resolves references itself
  (`resolveReference`, `backlinksOf`) in 14 places. Its one use of `targets` is `openDecisions`
  (`data/threads.store.ts`), which needs only targets with options. The Changes tab (`features/code/changes-tab`)
  renders every file's diff in one `@for`. Files after the 20th (`OPEN_FILES`) and diffs over 1 000 rows
  (`LARGE_DIFF`) start collapsed (`features/code/changes.ts`). Long diff lines wrap, so rows differ in height.
- **The CLI** builds its own full index from the folder for `check` and `refs`. `changebook comments` fetches
  `versions/:n` to label a thread's place (`lib/places.ts`, `targets.find(...).label`). The contract
  (`contract/bundles.ts`) checks a served index by `indexVersion === INDEX_VERSION`.

## Goals / Non-Goals

**Goals:** a stored and served index whose size grows with the number of files, not with their text. The server
reads the text of a file only when a request needs that file. The web loads a file's text only when it shows it. A
change inside today's limits never brings the server past its heap or the page to a stall. One model of "a version
plus files on demand" for the server, the web and the CLI.

**Non-Goals:** raising the limits. Deduplicating file contents across versions on disk (a backlog entry). Virtual
scrolling. A faster indexer for its own sake. Changing the bundle format or how references are written.

## Decisions

### D1 The stored index is a skeleton with file summaries

The stored and served index (`VersionIndex`, `INDEX_VERSION` 4) holds `bundle`, `walkthrough`, `openspec`, `context`,
`assets`, `refs`, `backlinks`, the targets that are not files (steps, blocks, nodes, items, specs, requirements,
scenarios, documents, sections, tasks, assets, `bundle`) with their text and options, and:

- `files`: per touched file a `FileSummary`: `path`, `change`, `oldPath`, `binary`, `omitted`, `added`, `deleted`,
  `hunks` (each `oldStart`, `oldLines`, `newStart`, `newLines`, `rows`), `runs` (as `changedRuns` gives them),
  `rows` (the rows the whole diff shows), `lines` (`{ old?, new? }`: line counts of the contents, when they are
  bundled), `hash` (SHA-256 of the final content's bytes, when bundled) and `patch` (`{ start, end }` byte offsets
  of its `diff --git` section in `changes.patch`);
- `contextFiles`: per context file its `path` and `lines`.

Text-bearing file targets (`patch:<path>`, `#hunk-n`, `#L…` runs, `code:<path>`) are not stored. `targetsOf(index)`
derives them, without text, from the summaries when the CLI's `refs` lists them.

_Why:_ every byte the index loses here exists once already in the version folder. The summary holds what the views
and checks need without the text: counts and kinds for the tree, `rows` for the placeholder height (D6), hunk ranges
and runs for locating and back-links, line counts for checking ranges, the hash for compare (D5).

_Alternative:_ store each file's parsed diff as its own JSON next to the index. It would save parsing per request,
but it doubles the diff on disk and adds hundreds of files per version. Parsing one file's slice is cheap, so the
byte range wins. Stored slices stay an easy upgrade if profiling says otherwise.

### D2 Locating and reading text are two steps

`locateReference(index, ref)` answers from the skeleton alone what `resolveReference` answers today without `text`:
ok with kind, label, path, lines and options, or the reason with suggestions. The reasons and suggestions stay the
same; the existing resolve tests run against both. `textOf(index, parts, ref)` adds the text and needs a
`FileParts` source: `(path) => { diff?: PatchFile; contents?: { old?: string; new?: string } } | undefined` for the
files the reference touches. Reading a file target's text when its parts are not in the source answers a
`not-loaded` error, never a wrong text.

`FileParts` sources:

- **CLI and checks**: the folder's file map, all files present. `indexBundle(files)` keeps answering a full
  `BundleIndex` for them as `{ index: VersionIndex, parts: FileParts }`, so `check` and `refs` keep their output.
- **API**: read from the version folder: the diff by slicing `changes.patch` at `files[i].patch` and parsing it
  with `parsePatch`, the contents from `files/before|after|context/<path>`.
- **Web**: a per-version cache filled from the server (D7).

_Why:_ resolution stays synchronous and pure. Whoever calls it loads the few files it needs first. An asynchronous
`resolveReference` would turn every template binding and every placement step into a promise.

### D3 One file's diff has a route

`GET /api/bundles/:id/versions/:n/diff/<path>` answers `{ path, diff: PatchFile }`: the slice of `changes.patch` at
the summary's byte range, parsed. A path the version does not touch is 404 `not-found`. The answer is cached for good
(`private, max-age=31536000, immutable`), like the version's files. Contents keep coming from `versions/:n/files/*`.
The path is looked up in the summaries, never joined onto the disk.

_Why:_ parsing in the browser would also work (`parsePatch` is browser-safe), but an answer in the format's own shape
keeps the web's code one shape. The server parses one slice, a few kB.

### D4 Placement prepares the files it needs, then places

Before each step `v-1 → v`, the API's placer looks at the anchor's target as placed so far. For a `patch:` or `code:`
target it loads that file's parts in `v-1`, and in `v` the file the summaries say it continues as (same path, or the
rename's new path). For a context file it loads the context file in both. Then it calls `placeAnchor(anchor, from,
to)` with `PlaceSource = VersionIndex & { parts }`. Placing walkthrough, OpenSpec and item anchors needs no file.
`placeAnchor` itself stays pure and synchronous. Its rename following (`followFile`) reads the summaries.

Skeletons are kept in an LRU of 32 versions (the in-flight sharing of `5507470` stays in front of it). File parts are
not cached on the server: a placement step reads at most two files, and the memo already makes a step happen once.

_Why:_ today a step parses two whole indexes. With 40 versions of 2 000 files that is 80 whole parses for one old
thread. A skeleton of a large change is around 1–2 MB parsed, so 32 of them fit in the heap easily.

### D5 Compare reads only what differs

`compareVersions(a, b, between, parts)` decides each file's status from the summaries: added, removed, unchanged when
the hashes match (or, without contents, when change kind, blob ids and mode match, as today). It reads the two
contents of a file only when the hashes differ, one file at a time, and line-diffs them as today. The answer's shape
does not change. The API passes a `FileParts` source that reads from both version folders.

### D6 The Changes tab: open bodies render near the viewport

- `OPEN_FILES` becomes 50; `LARGE_DIFF` (1 000 rows) stays. Whether a file starts collapsed reads `rows` from its
  summary.
- Each `app-file-diff` renders its header from the summary. Its body is in `@defer (on viewport; prefetch on idle)`
  with an explicit `when` trigger for D7's "go to". The `@placeholder` is a box of the estimated height:
  `rows × the row height of the chosen view + hunk separators`. While the diff is loading, the `@loading` block keeps
  that height and says "Loading the diff".
- The heights, measured in the spike (D8) in Chromium. At desktop width (1440 px, body about 1 084 px wide): the file
  header 44 px; a row of one visual line 20 px in unified, split and whole file alike (a split pair is as tall as
  its taller side); a hunk header 25.4 px; a gap ("Show N hidden lines") 25.4 px. So a unified body is
  `rows × 20 + (hunks + gaps) × 25.4` (measured: 18 rows, 2 hunks, 3 gaps = 487 px) and a whole file `lines × 20`
  (60 lines = 1 200 px). A wrapped line adds 20 px per extra visual line: unified holds about 110 characters per
  line, a split side about 53, so in split ordinary code wraps often (a file of 55-character lines showed every
  context pair at 40 px, its 500-character line at 200 px against 100 px in unified). At phone width (390 px):
  the header wraps to 77 px; a visual line is 17.4 px and holds about 40 characters, so most code rows are 34.8 or
  52.2 px; a hunk header wraps to 42.8 px; a gap stays 25.4 px. Phones have no split view (the layout control is
  hidden below 760 px). The estimate uses 20 px a row on desktop (split: 30 px, for its wraps) and 35 px on phones;
  `contain-intrinsic-size: auto` corrects it once a body has rendered.
- A rendered body gets `content-visibility: auto; contain-intrinsic-size: auto <estimate>px`. The browser skips
  painting it off screen and, through `auto`, remembers its last real height.
- `@defer` never turns back into its placeholder. A body once rendered keeps its state (expanded context, split or
  unified, line selection) when it scrolls away.
- A collapsed file renders only its header. Opening it sets the `when` trigger: the diff and contents are fetched,
  then the body renders.

_Why not virtual scrolling:_ `cdk-virtual-scroll-viewport` handles fixed row heights well. Its autosize strategy is
still in `cdk-experimental`, and open diffs range from 3 to 3 000 rows of differing heights. It would also work
against going to a file, revealing a line and the browser's own find. A page of headers plus deferred, unpainted
bodies keeps the DOM small enough for 2 000 files and keeps the page a page.

### D7 The web resolves over a file cache

`VersionStore` holds the skeleton. A new `FilePartsStore` (per version on screen) holds the parts that have arrived,
with `load(path)` (deduplicated, cached for the page's life) and a signal of the loaded paths. Its `parts` is the
`FileParts` source of D2.

- **Skeleton only**: file counts (`change-view`, `walkthrough-tab`), file order (`feedback-groups`), labels
  (`shared/comments/labels.ts`), "does this reference resolve" (`walkthrough-tab`), back-links (`data/references.ts`,
  `backlinksOf` reads hunk ranges from summaries), `openDecisions` (non-file targets).
- **One file**: `ref-preview`, `target-text`, `diff-pane`, `code-pane`, `file-diff`, `diff-marks`. Each asks the store
  for its path and renders a short loading line (or the placeholder height in the tab) until it has arrived.
- **Going to a file or a line** (tree, line reference, back-link, thread reveal): `load(path)`, set the body's `when`
  trigger, wait for the render, then scroll as today.

The mock API (`data/mock/*`) serves the same routes from an in-memory bundle.

### D8 A spike before the tab is rebuilt

The comment layer measures marks and pins in the diff bodies (`shared/comments/page-marks.ts`, `dom.ts`). In a body
with `content-visibility: auto` that is off screen, the browser does not lay out its contents, so a mark measured
there may answer a zero box. The spike adds `content-visibility: auto` to today's file bodies on a generated large
change and checks: pins of threads on files far below the viewport, revealing such a thread, selecting text across a
body's edge, and the browser's find. Pins that only need to be right on screen are fine. A pin that must be placed
off screen measures after the body renders (it is revealed first, D7), or the property moves to the inner diff table.

**The spike's answer** (task 1, 2026-12-15). A generated change of 500 touched files (3 changed lines each, every
tenth with a line of about 500 characters), published with the CLI to a local server, all 500 files open, five
threads on files 399 to 470 (lines, an old-side line, a range, a whole file). Driven with Playwright in headless
Chromium at 1440 × 900 and 390 × 844, once as today and once with
`content-visibility: auto; contain-intrinsic-size: auto 600px` on `app-diff-view` and `app-whole-file`:

- **Today's diff rows already skip.** `app-diff-lines` renders its rows in chunks of 150, each
  `content-visibility: auto` with an estimate of 20 px per item. The comment layer has lived inside skipped content
  since `add-web`; the property on the body adds an outer level of the same.
- **Pins and docks: right.** Pins in diff bodies are not measured: the layer puts them into the line's
  `data-cb-pin` slot or the row's last cell, and docked threads are rows of the diff. Before the body was on screen
  every pin sat on its row (same top, 20 × 20 px), and `getBoundingClientRect` on a row in a skipped body answered a
  real box, not a zero one (Chromium lays out the skipped subtree for the call). Only the absolute page position is
  an estimate while the bodies above are: it moved by 20–900 px once they rendered. Nothing in the comment layer
  uses an off-screen position except the reveal below. Only diagram pins (`overlay`) are measured, and they are not
  in diff bodies.
- **Reveal: the smooth scroll misses, with or without the property.** The comment layer's `#reveal`
  (`scrollIntoView({ block: 'center', behavior: 'smooth' })`), used by the Feedback list's "Show" (`?thread=`) and by
  `n`/`p`, aims at a position computed before the scroll. The bodies it passes render on the way and change their
  height, so it stops off target: today the line of file 400 ended 1 040 px below the viewport's top (out of view on
  a 900 px screen), with the property 1 460 px above it, and `n` from the top of the tab missed by 5–16 000 px. The
  instant scroll of `?at=` (`scrollToLead`: place, then place again a frame later) put the line exactly 152 px below
  the top in every run. An instant `scrollIntoView` landed the line in view (440 px, 463 px after the neighbours
  rendered); a second instant scroll a frame later centres it.
- **Selection: unchanged.** A drag across the edge between two bodies gives the "select within one part" hint, a
  drag inside the last line of a body opens the composer with its quote, and a drag held at the viewport's bottom
  auto-scrolls and extends the selection into bodies that were skipped (from file 401 to 408), as without the
  property.
- **Find: works headless.** `window.find` found a word in a skipped body near the end and scrolled it into view, in
  both runs and at both widths. Chromium's own Ctrl+F (find-in-page) could not be driven headless; Chromium
  documents that it searches `content-visibility: auto` content and reveals it. Firefox and Safari were not tried.
- **Cost.** Opening the tab took about 2 s with and without the property (500 files, 9 100 rows, 143 000 elements):
  the chunks already skip layout and paint, and the DOM is built either way. The saving comes from `@defer` (D6),
  not from the property. No console errors in any run.

**Decision.** The property goes on the rendered body (the `app-diff-view` or `app-whole-file` host), with
`contain-intrinsic-size: auto <estimate>px` from D6; the chunks inside keep theirs. Marks need no change: pins and
docks are placed in the DOM, not measured. The web package must change how it reveals: `#reveal` in
`comment-layer.component.ts` scrolls instantly and places again after a frame, as `scrollToLead` does (no smooth
scroll to a target that is not on screen), and after the body has rendered (D7's `when` trigger, then
`afterNextRender`). The chunk estimate in `diff-lines.component.ts` (`length × 20`) uses the heights below for
hunk headers and gaps too.

### D9 The limits stay

`LIMITS` does not change. With D1–D7, every part that grew with the text now grows with the number of files or with
what the owner looks at. A change past the limits is refused by `changebook check` and the server, as today.

## Risks / Trade-offs

- **[Placeholder heights are estimates]** Wrapped long lines make a body taller than `rows × row height`. A body
  rendered for the first time _above_ the viewport (scrolling up after a jump) then pushes the content down. →
  Scroll anchoring (`overflow-anchor`, on by default in Chromium and Firefox) keeps the view still. Once rendered,
  `contain-intrinsic-size: auto` remembers the real height. Safari has no scroll anchoring as far as we know: a small
  jump there is accepted.
- **[The DOM grows with what is read]** `@defer` never unrenders, so reading through a whole 2 000-file change keeps
  every body. → Only 50 start open, and closed files render only when opened. `content-visibility` keeps unpainted
  bodies cheap. Reading every file of a whole app build in one sitting is not a case to optimize.
- **[Publishing still holds the whole bundle once]** The server unpacks and indexes a version in memory on publish
  (up to 100 MiB unpacked). → No text-bearing targets are built anymore, so the peak drops. The skeleton is written
  and the file map released before the response. The e2e check publishes a large generated change under the image's
  heap.
- **[An old CLI against a new server]** `changebook comments` from before this change refuses an index of version 4.
  → The plugin's CLI is rebuilt in this change and the owner updates the plugin with the image. `GET /api/meta`
  names the API version, so the CLI can say "update the plugin" instead of a schema error.
- **[Two sources of truth for a file's text]** Summaries are derived from the same files the parts are read from, and
  versions never change, so they cannot drift. A test indexes the examples and checks every summary against a full
  parse.

## Migration Plan

1. Deploy the image. On its first read, each stored index of version 3 is rebuilt as version 4 (the existing path in
   `readVersionIndex`). That rebuild reads the version's folder once. A large old version's first open is slow, as a
   rebuild is today.
2. Update the plugin (its CLI) with the same release.
3. Rollback: the previous image finds `indexVersion` 4, rebuilds its version 3, and keeps working. Indexes flip once
   per version each way.

## Open Questions

- Whether `prefetch on idle` for the open bodies is worth it on a slow phone: decided by trying it on the e2e change.
