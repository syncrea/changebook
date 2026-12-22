# @changebook/format

The bundle format of changebook, version 2 (version 1 is still read): what a bundle is, how its references work,
how it is checked, where comments sit and how versions compare. The requirements are in
`openspec/changes/add-bundle-format/specs/` and, for format 2 (plans, context files, Mermaid syntax),
`openspec/changes/add-plan-phase/specs/` (after archiving: `openspec/specs/bundle-*`, `comment-anchors`,
`version-comparison`); the reasons in their `design.md`. The worked example is `examples/hello-bundle/` (format 1;
version 2: `examples/hello-bundle-v2/`).

## A bundle

A folder (or a `.tar.gz` of its content, without a leading folder):

```
bundle.json              the manifest
walkthrough.md           the story: a title, an intro, steps, blocks
changes.patch            git diff --no-color --no-ext-diff --find-renames --full-index <base> <head>
files/before/<path>      a touched file as it was at base   (modified, deleted, renamed: old path)
files/after/<path>       a touched file as it is at head    (added, modified, renamed: new path)
files/context/<path>     format 2: a file a code: reference names that the patch does not touch, as it is at head
openspec/                optional: proposal.md, design.md, tasks.md, specs/<capability>/spec.md
assets/                  optional: png, jpeg, webp or gif images the walkthrough shows (never SVG)
```

Nothing else is allowed. Paths have no `..` or `.` segments, no leading `/`, no backslash, no control character.

## bundle.json

Strict (unknown fields are an error). `format` is `2` (writers write 2; readers read 1 and 2); `phase` is `plan` or
`build` (format 2, required; a format 1 bundle is a `build`, `phaseOf(bundle)`); `id` matches `^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$` and
stays across versions; `version` is 1, 2, 3 … (the server accepts only its last version + 1); `title` (1–120),
`summary` (1–2000, inline Markdown); `repo` `{ name, remote?, branch? }`; `base` and `head` are 40-hex commits;
`author`; `status` is `draft` or `in-review`; `openspec` names the OpenSpec change in `openspec/`; `createdAt`;
from version 2 on `versionNote` (required) and `addresses` (`[{ comment, reply }]`, the comments this version
answers); `files`: one entry per file of the patch (`path`, `oldPath` for renames and copies, `change`,
`additions`, `deletions`, `binary`, `before`, `after`, `omitted: "binary" | "too-large"`); `tool`.

## The walkthrough

CommonMark with GFM tables and task lists, no raw HTML. Exactly one `#` heading, first: the title. The text up to the
first `##` is the step `intro`; every `##` starts a step named by the slug of its heading. The top-level Markdown
parts of a step (paragraph, list, table, quote, code, image, diagram, `###` heading) are its blocks, numbered from 1.
A fenced block with the info string `mermaid` is a diagram; its `click <id> "<ref>" ["tooltip"]` and
`click <id> href "<ref>" ["tooltip"]` lines link nodes (flowchart, class and state diagrams); callbacks are refused.

## References

| Reference                                     | Resolves to                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| `patch:src/a.ts`                              | the diff of that file (new path; the old path works for deleted and renamed) |
| `patch:src/a.ts#L10-L24`                      | new-side lines 10–24 as shown in the diff; every line must be in a hunk      |
| `patch:src/a.ts#old-L5-L8`                    | old-side lines 5–8 in the diff                                               |
| `patch:src/a.ts#hunk-2`                       | the second hunk of that file                                                 |
| `code:src/a.ts#L10-L24`                       | lines of the whole file after the change, anywhere in it                     |
| `code:src/a.ts#old-L10`                       | a line of the whole file before the change                                   |
| `code:src/b.ts#L3` (b.ts not touched)         | a line of `files/context/src/b.ts`, the same on both sides, "(unchanged)"    |
| `spec:auth`                                   | the delta spec `openspec/specs/auth/spec.md`                                 |
| `spec:auth#log-in-with-a-passkey`             | that requirement                                                             |
| `spec:auth#log-in-with-a-passkey/wrong-key`   | that scenario of the requirement                                             |
| `openspec:design#d3`                          | the design's heading "D3 …" (or any heading by its slug)                     |
| `openspec:tasks#2.3`                          | task 2.3                                                                     |
| `walk:the-guard-checks-it`                    | that step                                                                    |
| `walk:the-guard-checks-it/3`                  | its third block                                                              |
| `walk:the-guard-checks-it/2/api`              | node `api` of the diagram that is the step's second block                    |
| `walk:the-guard-checks-it/2~3`                | the third list item of the step's second block (`~3.1`: the first in it)     |
| `walk:the-guard-checks-it/3~r2`               | the second body row of the tables in the step's third block                  |
| `walk:login/1~m4`                             | the fourth message of the sequence diagram that is the step's first block    |
| `walk:login/1~n1`                             | its first note                                                               |
| `walk:data/1/Delivery%20Address`              | the entity `Delivery Address` of an ER diagram                               |
| `openspec:design#context~r5`                  | the fifth table row of the design's "Context"                                |
| `openspec:design#open-questions~2`            | the second top-level list item of the design's "Open Questions"              |
| `openspec:proposal~1`                         | the first list item before the proposal's first heading                      |
| `openspec:tasks#2.3~1`                        | the first list item nested under task 2.3                                    |
| `spec:auth#log-in-with-a-passkey~2`           | the second list item of the requirement's own text (before its scenarios)    |
| `spec:auth#log-in-with-a-passkey/wrong-key~2` | the second step (`- **THEN** …`) of that scenario                            |
| `asset:login.png`                             | `assets/login.png`                                                           |

References are used as link destinations, image sources (`asset:` only), in `click` lines and as comment
targets (`bundle` names the change as a whole). Paths are percent-encoded where needed: `%` `%25`, `#` `%23`, `?`
`%3F`, space `%20`, `(` `%28`, `)` `%29`. Other links may only be `https:`, `http:` or `mailto:`.

**List items** (`~<n>[.<n>…]`, at most six levels) follow a walkthrough block, an OpenSpec document, section or
task, a requirement or a scenario. Top-level items count on through the target's own body (a section up to the next
heading of any depth; a requirement up to its first scenario), by position, not by the number an ordered list shows;
nested items count inside their parent. Task lines of `tasks.md` and the lines of option lists are never items. An
item's text is what a reader sees of it, nested items included, option lists left out. `listItems(markdown)` gives
the tree; the numbering the web must agree with is `ITEM_FIXTURE` (`@changebook/format/testing/items`).

**Table rows** (`~r<n>`) follow the same targets. The body rows of every table in the target's own body count on from
table to table, apart from the list items, tables in quotes and list items included; a header row is no target, rows
under a task are the task's. A row's text is its cells joined by tabs, its name the first cell. `tableRows(markdown)`
and `taskRows(markdown)` give them; the web must agree with `ROW_FIXTURE` (`@changebook/format/testing/rows`).

**Parts of diagrams**: whether `click` lines can link a kind's nodes (`linkable`) and whether its parts are places for
comments (`commentable`, `COMMENTABLE_DIAGRAMS`) are two things. Flowchart, class and state diagrams are both.
Commentable only are the participants (`/<id>`), messages (`~m<n>`) and notes (`~n<n>`) of a sequence diagram, counted
in source order, the entities of an ER diagram, and the named boxes of C4, architecture (services), requirement, kanban
and block diagrams. `parseDiagram` reads them without Mermaid (`nodes`, `messages`, `notes`); a message's text is
`login page → API: signature` (`messageText`). `DIAGRAM_FIXTURE` (`@changebook/format/testing/diagrams`) holds what the
readers and Mermaid's drawing must agree on. A box id is one segment, percent-encoded but for letters, digits, `_`, `-`
and `.` (`encodeNode`); `patch:`, `code:` and `asset:` read `~r3` as part of the path.

**Slugs**: `ß` → `ss`, NFKD, combining marks dropped, lowercase, every run outside `[a-z0-9]` → `-`, trimmed, empty →
`section`; the second equal slug in a document gets `-2`, the third `-3`. Requirements slug the text after
`Requirement:`, scenarios the text after `Scenario:` (unique within their requirement). `intro` is reserved.

## Quick decisions

A bullet list whose every item is one line `( ) <words>` or `(*) <words>` is an **option list**: the possible
answers of what it follows. Nested in a list item it belongs to that item; at the top level of a walkthrough step to
the block right before it (it is no block of its own); at the top level of an OpenSpec section or of a requirement's
own text to that section or requirement. `(*)` (Prettier writes `(\*)`) marks the one option the author recommends;
it is not a pick. Each option's id is the slug of its words. 2–6 options of 1–80 characters, no link, image or nested
list. Write `\( )` for a literal list that is not meant as options. The index lists a decision's options with its
target (`Target.options`: `{ id, label, recommended? }`).

```markdown
- Should `publish` refuse a bundle without a walkthrough?
  - ( ) Yes, refuse it
  - (\*) No, warn only
```

## Checks

`checkBundle(files)` answers findings `{ severity, code, message, file?, line?, details? }`; any `error` blocks
packing and publishing. Errors: `schema`, `unknown-format`, `missing-file`, `unexpected-file`, `bad-path`,
`path-too-long`, `files-mismatch`, `patch-mismatch`, `patch-parse`, `walkthrough-title`, `unresolved-reference`,
`bad-reference`, `unsafe-link`, `external-image`, `image-not-asset`, `diagram-callback`, `diagram-click`,
`unknown-node`, `mermaid-reserved-id` (a flowchart node id Mermaid reads as a keyword, e.g. `graph`, `end`),
`openspec-missing`, `openspec-unnamed`, `asset-type`, `too-large`, `too-many-entries`, `too-many-files`,
`too-many-references`, and for option lists `option-list-mixed` (some items options, some not), `option-list-orphan`
(nothing before it to answer, or in a scenario), `option-list-twice` (a second list for one target), `option-count`,
`option-duplicate`, `option-text`, `option-recommended` (more than one `(*)`), `context-touched` (a context file
whose path the patch touches; more than 200 context files are `too-many-files`). Warnings: `option-marked` (`(x)`:
options are never pre-picked), `unreferenced-files` (a walkthrough link to the OpenSpec change, `openspec:` or
`spec:`, counts as mentioning the touched files under `openspec/changes/<change>/`), `step-without-reference`,
`step-too-long` (over 400 words), `no-steps`, `no-diagram`, `no-picture`
(interface files are touched, or a plan refers to some, and the walkthrough shows no `asset:`), `raw-html`, `file-omitted`, `click-not-linkable`,
`mermaid-directive`, `unused-context` (a context file no `code:` reference names), `plan-touches-code` (a plan whose
patch touches files other than plan documents: anything under `openspec/`, or Markdown, text, reStructuredText or
AsciiDoc files).

`checkDiagrams(index, parse)` checks Mermaid's syntax with a parser the caller injects
(`DiagramParser`: `(source) => Promise<{ ok: true } | { ok: false, message, line? }>`; the CLI hands in Mermaid's
own): each diagram without its `click` lines and directives, a failure as the error `mermaid-syntax` at its
walkthrough line. The format itself stays free of Mermaid.

## Comment anchors

`{ version, target, quote?: { exact, prefix, suffix }, snapshot, options? }`: the version the comment was made on, a
reference (or `bundle`), selected text with up to 32 characters around it, the target's text then and, for a
decision, its options then (taken by the server with `anchorPartsOf`; `snapshotOf` answers the text alone).
`placeAnchor(anchor, from, to)` answers `same`, `moved` (with the new target), `changed` or `outdated`. It reads the
parts of at most one file of `to`, the one `placementFiles(target, from, to)` names (none for targets that are not
files, none of `from`); the caller loads it first, and placing without it throws. A list item
is placed by its parent, then an item of equal text (nearest first, else elsewhere in the same document or step),
then the most similar item (word similarity at least 0.6) or the same path as `changed`. A table row, message or note is
placed by its parent, then by comparing the whole list of both versions (`follow`): an equal one is `same` or `moved`
(a row also in another table of the document or step); the only row with the same first cell, the most similar one, or
the only new one between the same neighbours is `changed`; else `outdated`, never the one that only has its number.
Participants count as the same by id, else by name. A box is placed by its id in the block that continues its diagram,
else in the step, else by its name. A walkthrough step, block or
node first finds its step: the same slug, else the step whose heading is most similar (at least 0.6), else the step
holding most of its blocks' texts; a block then climbs equal text (`same`/`moved`), the most similar block of its
kind (`changed`), the same number (`changed`), equal text in any step (`moved`). Lines of a context file follow it
into its context copy or, once the file is touched, into its after-content. A quote that is gone, or
options that differ, turn `same` and `moved` into `changed`. A pick of a decision is a comment with
`choice: { option }` (the thread answers `choice: { option, label }`).

## The index

`indexBundle(files)` answers `{ index, parts }` (lean-version-index D1, D2). `index` is a **skeleton**
(`VersionIndex`, `INDEX_VERSION` 5), the plain data the server stores and serves: `bundle`, `walkthrough`,
`openspec`, `context`, `assets`, the references made (`refs`) and the back-links, the targets that are not files
(steps, blocks, nodes, items, rows, messages, notes, specs, requirements, scenarios, documents, sections, tasks, assets, `bundle`) with
their text and options, and

- `files`: per touched file a `FileSummary`: `path`, `oldPath`, `change`, `binary`, `omitted`, `added`, `deleted`,
  `hunks` (`header`, `oldStart`, `oldLines`, `newStart`, `newLines`, `rows`), `runs` (`changedRuns`), `rows` (the
  lines the whole diff shows), `lines` (`{ old?, new? }`: line counts of the bundled contents), `hash` (SHA-256 hex
  of the final content: the after-content, a deleted file's before-content; binary files have none), `patch`
  (`{ start, end, line }`: its `diff --git` section as byte offsets into the UTF-8 bytes of `changes.patch`, and the
  line it starts on); `index` and `newMode` only when there is no hash (compare's fallback);
- `contextFiles`: per context file its `path` and `lines`.

No diff line and no file content is stored: the skeleton grows with the number of files, not with their text.
`parts` is a `FileParts` source, `(path) => { diff?, contents?: { old?, new? } } | undefined` (a context file's
content as `new`), here over the file map (`partsFromFiles`). The server reads one file's diff by its range
(`diffAt(changesPatch, summary.patch)`) and its contents from `files/`; the web caches what it loads.

- `locateReference(index, ref)` answers from the skeleton alone: kind, label, path, lines, options, or why the
  reference does not resolve, with suggestions. It reads no file.
- `readTarget(index, parts, ref)` adds the text; for a diff, hunk, run or `code:` target it reads that one file's
  parts, and answers `not-loaded` when they are missing (never a wrong text). `NO_PARTS` reads targets that are
  not files.
- `targetsOf(index)` lists every target, deriving the file targets (without text) from the summaries;
  `backlinksOf(index, ref)` reads hunk ranges and runs from them. `versionSource({ index, parts })` is the
  `VersionSource` (`VersionIndex & { parts }`) that `snapshotOf`, `anchorPartsOf`, `placeAnchor` and
  `compareVersions` take.

## Limits

Archive 25 MiB compressed, 100 MiB unpacked, 5 000 entries; 2 000 touched files; 200 context files; the patch 20 MiB; one file under
`files/` 2 MiB (else left out as `omitted: "too-large"`); the walkthrough and each OpenSpec document 1 MiB; one asset
5 MiB; one diagram 50 000 characters; 5 000 references; paths 255 bytes. (`LIMITS`; the server may lower them.)

## The library

- `@changebook/format` (browser-safe): `readBundleJson`, the schemas (`bundleJsonSchema`, `findingSchema`,
  `anchorSchema`), `parseReference` / `formatReference` / `classifyLink`, `slug` / `uniqueSlugs`, `parsePatch` /
  `applyHunks`, `parseWalkthrough` / `parseDiagram`, `parseOpenSpecDoc` / `parseDeltaSpec` / `parseTasks`,
  `indexBundle` (`{ index, parts }`) / `locateReference` / `readTarget` / `targetsOf` / `backlinksOf` /
  `versionSource` / `partsFromFiles` / `diffAt` / `contextPath`, `sha256Hex`, `checkBundle`, `checkDiagrams` / `DiagramParser`, `phaseOf` / `phaseSchema`,
  `listItems` / `optionList` / `flatItems` / `itemAt`, `tableRows` / `taskRows`, `encodeNode` / `formatPart`,
  `boxWord` / `messageText`, `snapshotOf` / `anchorPartsOf` / `placeAnchor` / `placementFiles` / `quoteOf`, `compareVersions` (status
  from the hashes; reads the contents of only the files whose hashes differ), `LIMITS`, `Result`, and the API
  contract.
- `@changebook/format/contract`: the API's bodies, answers, errors and events as zod schemas (`versionAnswerSchema`
  carries the skeleton; `fileDiffAnswerSchema` is `{ path, diff }`), `apiPaths` (`versionDiff(id, n, path)`:
  `GET /api/bundles/:id/versions/:n/diff/<path>`).
- `@changebook/format/archive` (Node): `packBundle`, `readArchive`, `readBundleFolder`, `writeBundleFolder`.
- `@changebook/format/testing` (Node, specs only): `loadExample`, `buildBundle` (format 2; `phase`, `context`),
  `planBundle` (a plan with a context file that checks clean), `largeBundle` (n files of m lines, in memory),
  `withFiles`, `withBundleJson`, `ITEM_FIXTURE`; `ROW_FIXTURE`, `DIAGRAM_FIXTURE` (`SEQUENCE_FIXTURE`,
  `BOX_FIXTURE`); alone and browser-safe: `@changebook/format/testing/items`, `/rows` and `/diagrams`.

`scripts/make-example.mjs` remakes the examples from a throwaway git repository, `scripts/make-patch-fixtures.mjs`
the patch parser's fixture (`packages/format/fixtures/patch`).
