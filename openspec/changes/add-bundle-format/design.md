# Design: the bundle format, its references and the workspace

## Context

Nothing exists yet. The model for stack and conventions is origami (the owner's sibling project): Nx 24 with npm
workspaces, Node 24, TypeScript 6 (`nodenext`, strict, composite projects), Vitest 4, ESLint 10 with
`typescript-eslint`, Prettier (`singleQuote`), zod 4, libraries whose `main` points at `src/index.ts` and that are
bundled by source into what ships. changebook copies that shape and leaves out what it does not need (release
tooling, version plans, many packages).

Who reads the format:

| Reader          | What it needs from `@changebook/format`                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| CLI (`add-cli`) | schemas, writing `bundle.json`, the checks, the index (to list targets), archives                |
| API (`add-api`) | schemas, archives (unpack with limits), the checks, the index, anchors, comparison, the contract |
| Web (`add-web`) | the index (links, back-links), the parsers, anchors, the contract; must run in a browser         |
| Skill           | the documentation of the format and the grammar (this design and the specs)                      |

## Goals / Non-Goals

**Goals:** one precise, versioned format that an agent can write by hand and a machine can check completely; one
reference grammar for text and diagrams; every reference checkable before publishing; comments that survive into
the next version where they still make sense; a library small enough to run in the browser.

**Non-Goals:** binary diffs, patches of several repositories in one bundle, applying patches to a repository,
rendering (the web's job), storage (the API's job), syntax checking of Mermaid (the web's job, D9).

## Decisions

### D1 A small Nx workspace like origami's

Root: `package.json` (`"type": "module"`, workspaces `packages/*` and `apps/*`, engines `node >=24`), `nx.json`
with `@nx/js/typescript` (typecheck, build) and `@nx/vitest` (test), `tsconfig.base.json` copied from origami with
the custom condition `@changebook/source`, `eslint.config.mjs` reduced to the TypeScript and Angular rules of
origami's guidelines, `.prettierrc` (`singleQuote`), `.npmrc` (`save-exact`), `.nvmrc` (24). Scripts: `build`,
`test`, `typecheck`, `lint`, `format`. No release tooling: the image is the release (`add-deployment`).

_Alternative_: a plain npm workspace with `tsc -b` and Vitest. Rejected: the owner prefers origami's stack, and Nx
caching and `run-many` pay off with four projects and an Angular app.

### D2 One library, `@changebook/format`, browser-safe with one Node-only entry

`packages/format` exports from `src/index.ts` everything that is pure (no `node:` imports, no DOM): schemas,
parsers, references, index, checks, anchors, comparison, the API contract (`src/contract/`). The subpath
`@changebook/format/archive` holds the tar.gz code, which needs `node:zlib`. A lint rule (`no-restricted-imports`
of `node:*` outside `src/archive/`) and a spec that imports the root entry in a jsdom environment keep it
browser-safe.

_Alternative_: separate `format`, `contract` and `archive` packages as origami does (`web-contract`). Rejected for
now: three small packages with one reader each cost more in tsconfig references than they buy. The subpath keeps
the split possible.

### D3 A bundle is a folder; the archive is a gzip'd ustar of that folder

```
<bundle>/
  bundle.json              manifest (D4)
  walkthrough.md           the story (D6)
  changes.patch            git diff base..head (D5)
  files/before/<path>      a touched file as it was at base   (modified, deleted, renamed: old path)
  files/after/<path>       a touched file as it is at head    (added, modified, renamed, copied: new path)
  openspec/                optional: the OpenSpec change, as in the product repo
    proposal.md  design.md  tasks.md  specs/<capability>/spec.md
  assets/                  optional: images the walkthrough shows (png, jpeg, webp, gif)
```

Nothing else is allowed at any level (a finding, not silently ignored). The archive (`<id>-v<n>.tar.gz`) holds the
folder's content at its root, without a leading folder name, written deterministically: entries sorted by path,
mode 0644 for files and 0755 for folders, owner 0, mtime 0, ustar headers only (paths up to 255 bytes via the
prefix field; longer paths are refused by `pack` and by the checks).

_Why our own tar_: reading is the security boundary of the server (paths, links, sizes); a dependency would bring
features we must then switch off (symlinks, hardlinks, pax, devices). Reading accepts only regular files and
folders, refuses `..`, absolute paths, backslashes, NUL, duplicate entries and any type flag other than `0`/`5`,
and stops at the limits (D11) while it streams, before anything is written. origami has done the same
(`packages/backups`, "our own tar").

_Alternatives_: JSON with base64 contents (33 % larger, binary assets awkward, one big body to parse); multipart
with one part per file (a dependency on the server, no single artifact to keep and to download again).

### D4 `bundle.json`

```jsonc
{
  "format": 1, // the format version; readers refuse an unknown one
  "id": "passkey-login", // ^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$, stable across versions
  "version": 2, // 1, 2, 3 …: the version this bundle is (D12)
  "title": "Log in with a passkey", // 1..120 chars
  "summary": "One paragraph: what changes for whom, and why.", // 1..2000 chars, Markdown inline
  "repo": {
    "name": "origami", // 1..80 chars, the product
    "remote": "git@github.com:org/origami.git", // optional, shown, never fetched
    "branch": "feat/passkey", // optional
  },
  "base": "3f2a…", // 40 hex: the commit the change starts from
  "head": "9c1d…", // 40 hex: the commit the change ends at
  "author": "claude (origami session 01TR…)", // free text, 1..120 chars
  "status": "in-review", // what the publisher asks for: "draft" | "in-review"
  "openspec": "add-passkey-login", // optional: the OpenSpec change in openspec/
  "createdAt": "2026-12-14T10:02:00Z", // when the bundle was packed
  "versionNote": "Moved the check into the guard, as asked.", // required from version 2 on, 1..4000 chars
  "addresses": [
    // comments this version answers (from version 2 on), may be empty
    {
      "comment": "c_7k2qm4xd9a",
      "reply": "Done: the guard checks it now ([guard](patch:src/guard.ts#L12-L30)).",
    },
  ],
  "files": [
    // written by the CLI from the patch; must match it (bundle-checks)
    {
      "path": "src/guard.ts",
      "change": "modified",
      "additions": 19,
      "deletions": 3,
      "binary": false,
      "before": true,
      "after": true,
    },
    {
      "path": "src/passkey.ts",
      "change": "added",
      "additions": 120,
      "deletions": 0,
      "binary": false,
      "before": false,
      "after": true,
    },
    {
      "path": "src/old-login.ts",
      "oldPath": "src/login.ts",
      "change": "renamed",
      "additions": 2,
      "deletions": 2,
      "binary": false,
      "before": true,
      "after": true,
    },
    {
      "path": "docs/logo.png",
      "change": "modified",
      "binary": true,
      "before": false,
      "after": false,
      "omitted": "binary",
    },
  ],
  "tool": { "name": "changebook", "version": "0.1.0" },
}
```

`before`/`after` say whether `files/before/<oldPath ?? path>` and `files/after/<path>` are in the bundle; a file is
left out only as `omitted: "binary" | "too-large"` (D11). `change` is one of `added`, `modified`, `deleted`,
`renamed`, `copied`. The schema is strict: unknown fields are an error, so typos surface.

The server keeps more about a change (its status in review, the list of versions); that is not part of the
bundle. The `status` here is only what the publisher asks for.

### D5 `changes.patch` is plain `git diff` output

Written by `git diff --no-color --no-ext-diff --find-renames --full-index base head`, always between two commits
(uncommitted changes are never part of a bundle; no `--binary`: binary files
appear as `Binary files … differ`). The parser reads the extended headers git writes (`diff --git`, `new file
mode`, `deleted file mode`, `rename from/to`, `copy from/to`, `similarity index`, `index`, `Binary files`), the
`---`/`+++` lines, hunks (`@@ -a,b +c,d @@ section`) and `\ No newline at end of file`. Paths in headers may be
C-quoted by git (`"a/sp\303\244ce.ts"`): the parser unquotes them. The result per file: paths, change kind, binary
flag, hunks with each line's kind (`context`, `add`, `del`), old and new line numbers.

The patch and the files must agree: applying each text file's hunks to `files/before/…` gives `files/after/…` byte
for byte (line endings kept). This is what lets the web show a whole file around a hunk and lets comparison work
on whole files.

### D6 `walkthrough.md`: a title, an intro, steps, blocks

CommonMark plus GFM tables and task lists (as `marked` lexes them), no raw HTML (HTML in the source is shown as
text by the web, and the check warns).

- **Title**: exactly one `#` heading, first in the file.
- **Intro**: what comes between the title and the first `##`: the step `intro` (may be empty).
- **Steps**: each `##` heading starts a step; its slug (D8) names it. `###` and lower are headings inside a step.
  The steps tell the change in the order it was built or should be understood ("First we…", "Then we needed…"),
  not file by file. The check warns about a walkthrough with no step, and about a step longer than 400 words
  ("split it").
- **Blocks**: the top-level Markdown tokens of a step (paragraph, list, table, blockquote, code block, image,
  Mermaid diagram, `###` heading), numbered from 1 in each step; the step's own `##` heading is not a block.
  Blocks are what a comment on the walkthrough attaches to.
- **Diagrams**: a fenced block with the info string `mermaid`. Its `click` lines (D9) link nodes to references.

### D7 The reference grammar

A reference is a string `scheme:target`, used as a Markdown link destination
(`[the guard](patch:src/guard.ts#L12-L30)`), as an image source (`![login](asset:login.png)`), in a Mermaid
`click` line, and as the target of a comment anchor.

```abnf
reference    = patch-ref / code-ref / spec-ref / openspec-ref / walk-ref / asset-ref
patch-ref    = "patch:" path [ "#" ( lines / "hunk-" num ) ]
code-ref     = "code:" path [ "#" lines ]
lines        = [ "old-" ] "L" num [ "-L" num ]         ; new side unless "old-"; first <= last
spec-ref     = "spec:" slug [ "#" slug [ "/" slug ] ]   ; capability, requirement, scenario
openspec-ref = "openspec:" ( "proposal" / "design" / "tasks" ) [ "#" anchor ]
walk-ref     = "walk:" slug [ "/" num [ "/" node-id ] ] ; step, block, diagram node
asset-ref    = "asset:" path
path         = segment *( "/" segment )                 ; percent-encoded where needed (below)
segment      = 1*pchar                                  ; not ".", not ".."
num          = %x31-39 *DIGIT                           ; 1, 2, … (no leading zero)
slug         = 1*( %x61-7A / DIGIT / "-" )             ; D8
anchor       = slug / task-number
task-number  = num *( "." num )                         ; 2.3
node-id      = ALPHA *( ALPHA / DIGIT / "_" / "-" )     ; a Mermaid node id
```

Meanings:

| Reference                                   | Resolves to                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `patch:src/a.ts`                            | the diff of that file (its new path; the old path also works for deleted and renamed) |
| `patch:src/a.ts#L10-L24`                    | new-side lines 10–24 as shown in the diff; every line must lie inside a hunk          |
| `patch:src/a.ts#old-L5-L8`                  | old-side lines 5–8 in the diff (deleted or context lines)                             |
| `patch:src/a.ts#hunk-2`                     | the second hunk of that file                                                          |
| `code:src/a.ts#L10-L24`                     | lines of the whole file after the change (`files/after`), anywhere in the file        |
| `code:src/a.ts#old-L10`                     | a line of the whole file before the change (`files/before`)                           |
| `spec:auth`                                 | the delta spec `openspec/specs/auth/spec.md`                                          |
| `spec:auth#log-in-with-a-passkey`           | the requirement "Log in with a passkey" in it                                         |
| `spec:auth#log-in-with-a-passkey/wrong-key` | the scenario "Wrong key" of that requirement                                          |
| `openspec:design#d3`                        | the design's heading "D3 …" (short anchor, D8), or any heading by its slug            |
| `openspec:tasks#2.3`                        | task 2.3 of `tasks.md`                                                                |
| `walk:the-guard-checks-it`                  | that step of the walkthrough                                                          |
| `walk:the-guard-checks-it/3`                | its third block                                                                       |
| `walk:the-guard-checks-it/2/api`            | node `api` of the diagram that is the step's second block                             |
| `asset:login.png`                           | `assets/login.png`                                                                    |

Paths are percent-encoded where a character would break the grammar or a Markdown link: `%` as `%25`, `#` as
`%23`, `?` as `%3F`, space as `%20`, `(` `)` as `%28` `%29`; every other UTF-8 character may stand as is.
Resolution decodes first, then looks the path up; `pack` and the checks refuse a path in the bundle that contains
a control character.

Links that are not references are allowed only as `https:`, `http:` and `mailto:`; relative links and every other
scheme are an error (bundle-checks). A heading link inside a walkthrough (`#some-heading`) is written as `walk:`.

_Alternatives_: GitHub-style URLs (`blob/<sha>/path#L10`) need a forge and a network, and say nothing about the
diff; a custom Markdown syntax (`[[patch:…]]`) would not render anywhere else and needs its own parser in Mermaid
labels.

### D8 Slugs

`slug(text)`: `ß` becomes `ss`, then Unicode NFKD, drop combining marks, lowercase, every run of characters outside `[a-z0-9]` becomes one
`-`, trim `-` at both ends; empty becomes `section`. Inside one document, the second equal slug gets `-2`, the
third `-3`, in document order. Applied to:

- walkthrough `##` headings (step slugs; `intro` is reserved, a heading whose slug is `intro` becomes `intro-2`);
- OpenSpec headings in proposal and design; a design heading whose text starts with `D<number>` (as "D3 Our own
  tar") also answers to the short anchor `d<number>`;
- requirements: the text after `Requirement:` in `### Requirement: …`; scenarios: after `Scenario:` in
  `#### Scenario: …`, unique within their requirement;
- capabilities: the folder name under `openspec/specs/` (already kebab-case).

### D9 Mermaid nodes link through `click` lines

```mermaid
flowchart LR
  cli[changebook publish] --> api[POST /api/bundles/:id/versions]
  api --> store[(versions on disk)]
  click cli "patch:packages/cli/src/publish.ts#L1-L60"
  click api href "spec:api-bundles#publish-a-version" "The route's requirement"
```

The format accepts the two `click` forms that name a link, `click <id> "<ref>" ["tooltip"]` and
`click <id> href "<ref>" ["tooltip"]` (Mermaid's `_blank`/`_self` targets are allowed and ignored). Callback forms
(`click id call fn()`, `click id fn`) are an error: they would name script. `click` lines are found by the
walkthrough parser line by line (`^\s*click\s+`), not by Mermaid, so the CLI needs no browser.

The web removes every `click` line before it hands the source to Mermaid and attaches the links itself (`add-web`
D5); Mermaid never sees a link. Clickable nodes work in the diagram types whose nodes Mermaid renders with ids:
`flowchart`/`graph`, `classDiagram`, `stateDiagram-v2`. A `click` in another type is a warning. That the node id
exists in the diagram is checked by a light scan of the source (the id appears as a node definition or in an
edge); a full Mermaid parse is left to the web, which shows a syntax error in place (decided with the owner: a check in
the CLI would need Mermaid with a DOM, jsdom, for little gain).

### D10 The bundle index

`indexBundle(files)` reads a bundle (a map of path → bytes, so it works on a folder, an archive and in a browser)
and answers:

- `targets`: every addressable thing with its reference, a label for people ("Lines 12–30 of src/guard.ts",
  "Requirement 'Log in with a passkey'") and its snapshot text (D13);
- `refs`: every reference made, where it is made (`walk:<step>/<block>`, `walk:<step>/<block>/<node>`, or a place
  in an OpenSpec document), and what it resolves to (a target, or a finding);
- `backlinks`: per target, the places that refer to it (also for a line range that lies inside a referenced
  range, so a diff line knows it is covered);
- the parsed patch, walkthrough (steps, blocks, diagrams) and OpenSpec documents.

The web renders from the index; the API computes it once per version and serves it (`add-api`); the CLI uses it to
list targets (`changebook refs`) and to check.

### D11 Limits

Defaults, the same constants for the CLI's checks and the server's reading (the server may lower them through its
configuration, never raise them above what the web can render):

| What                                                  | Limit        |
| ----------------------------------------------------- | ------------ |
| archive, compressed                                   | 25 MiB       |
| bundle, unpacked                                      | 100 MiB      |
| entries in an archive                                 | 5 000        |
| touched files                                         | 2 000        |
| `changes.patch`                                       | 20 MiB       |
| one file under `files/` (else `omitted: too-large`)   | 2 MiB        |
| `walkthrough.md`; one OpenSpec document               | 1 MiB        |
| one asset (png, jpeg, webp, gif; magic bytes checked) | 5 MiB        |
| one Mermaid diagram's source                          | 50 000 chars |
| references in one bundle                              | 5 000        |
| path in an archive                                    | 255 bytes    |

### D12 Versions are numbered by the bundle and immutable on the server

`version` in `bundle.json` is the version this bundle will be: 1 for a new id, the last published version + 1 for
an update. The server accepts a bundle only if `version` is exactly its last version + 1 (1 for an unknown id) and
answers a conflict otherwise; so two agents cannot overwrite each other silently, and a re-publish of the same
content is visible. A published version is never changed or deleted by the API (`add-api`).

From version 2 on, `versionNote` is required and `addresses` lists the comments this version answers, each with a
reply. The server checks those ids against its comments; the format only checks the shape.

### D13 Comment anchors: a target, an optional quote, a snapshot

```ts
interface Anchor {
  readonly version: number; // the version the comment was made on; never changes
  readonly target: string; // a reference (D7), or "bundle" for the change as a whole
  readonly quote?: TextQuote; // selected text inside the target
  readonly snapshot: string; // the target's text when the comment was made (set by the server)
}
interface TextQuote {
  readonly exact: string;
  readonly prefix: string;
  readonly suffix: string;
} // W3C TextQuoteSelector, prefix/suffix up to 32 chars
```

Every commentable element in the web is a target with a reference: a walkthrough block (`walk:s/3`), a diagram
node (`walk:s/2/api`), a diff line range (`patch:a.ts#L12-L14`, one side, one file), a whole file's diff
(`patch:a.ts`), a requirement or scenario (`spec:…`), an OpenSpec heading section (`openspec:design#d3`), a task
(`openspec:tasks#2.3`), and the bundle itself (`bundle`). A text selection is a quote inside one target. The
snapshot is the target's text (the lines, the block's text, the node's label, the section's text), taken by the
server from the index of that version, so the anchor carries what it pointed at.

`placeAnchor(anchor, fromIndex, toIndex)` answers where the comment belongs in a later version:

| Result     | When                                                                                                                                                                                                                                 | Shown as                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| `same`     | the target resolves in the new version and its text equals the snapshot                                                                                                                                                              | at its place                     |
| `moved`    | the snapshot text is found elsewhere: lines in the same file (following a rename) nearest to the old place; a block with equal text in the same step, else in any step; a node with the same id in a diagram whose step slug matches | at the new place (new reference) |
| `changed`  | the target still resolves (same file and overlapping lines, same requirement slug, same step and block number, same node id) but its text differs                                                                                    | at its place, "changed since vN" |
| `outdated` | none of the above                                                                                                                                                                                                                    | in the "outdated" list           |

A quote is then searched inside the placed target (exact, then by prefix and suffix); if it is not found, a
`same` or `moved` placement becomes `changed`. The function is pure and deterministic; the server computes
placements on reading and caches them (`add-api`). The anchor itself never changes, so the comment can always be
shown on its own version.

_Alternatives_: re-anchoring by line numbers only (wrong as soon as lines shift), or marking every comment outdated
on a new version (loses the thread where it still fits).

### D14 Version comparison

`compareVersions(a, b)` (two bundles, as file maps) answers:

- **base**: whether `base` changed (the change was rebased); then file comparisons are labelled "after rebase".
- **files**: per path in either version: `added-in-b`, `removed-in-b`, `unchanged`, or `changed` with a line diff
  of the after-contents (`files/after`, else `files/before` for deleted files) of a and b, as hunks; binary or
  omitted files only as changed or not by size and patch header.
- **walkthrough**: per step (matched by slug), `added`, `removed`, `unchanged` or `changed` with a block diff.
- **openspec**: per document and per requirement, the same.
- **notes**: `versionNote` and `addresses` of every version after a up to b.

Line diffs use `diff` (jsdiff, `structuredPatch`), pure JavaScript; it is also what the web uses for the walkthrough
block diff.

### D15 The API contract lives here

`src/contract/` holds the zod schemas and types of every API body (requests and answers), the error shape
(`{ code, message, details? }`), the list of every error code the API answers (`API_ERROR_CODES`; the shape keeps
`code` a string so a client reads a newer server's codes too), the `details` of 400 `invalid-bundle`
(`{ findings: Finding[] }`) and the event shapes of the event stream. The routes themselves are specified in
`add-api`; the schemas are built here so the CLI, the API and the web compile against the same types. A change of
a route's body changes this folder first.

## Worked example: `examples/hello-bundle`

A tiny product `hello` (one file, `src/greet.ts`) gets a `--name` option. The groundwork builds this bundle as files
under `examples/hello-bundle/` from a real two-commit repository made by a spec helper, and every package's specs
use it (and a version 2 of it, `examples/hello-bundle-v2/`, that answers a comment).

`changes.patch`:

```diff
diff --git a/src/greet.ts b/src/greet.ts
index 5d1c…40 hex… 100644
--- a/src/greet.ts
+++ b/src/greet.ts
@@ -1,5 +1,8 @@
-export const greet = (): string => 'Hello, world';
+export const greet = (name?: string): string =>
+  `Hello, ${name ?? 'world'}`;

-export const main = (): void => {
-  console.log(greet());
+export const main = (argv: readonly string[]): void => {
+  const index = argv.indexOf('--name');
+  const name = index === -1 ? undefined : argv[index + 1];
+  console.log(greet(name));
 };
```

`walkthrough.md`:

````markdown
# Greet someone by name

`hello` greeted only the world. Now `--name Ada` greets Ada; without it, nothing changes.

## First the greeting takes a name

[`greet`](patch:src/greet.ts#L1-L2) gets an optional `name` and falls back to `world`, so every caller
that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

## Then the command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "patch:src/greet.ts#L4-L8"
  click greet "patch:src/greet.ts#L1-L2"
```

[`main`](patch:src/greet.ts#L4-L8) looks for `--name` and hands the next argument on. A missing value
after `--name` gives `undefined`, so `greet` still says "Hello, world" (see
[the decision](openspec:design#d1)).
````

`bundle.json` (abridged): `{ "format": 1, "id": "hello-name", "version": 1, "title": "Greet someone by name",
"repo": { "name": "hello" }, "openspec": "add-name", "files": [{ "path": "src/greet.ts", "change": "modified",
"additions": 6, "deletions": 3, "binary": false, "before": true, "after": true }], … }`, and `openspec/` holds the
change `add-name` with `specs/greeting/spec.md` (`### Requirement: Greet by name`) and `design.md` (`### D1 A missing
value falls back`).

Its index resolves, among others: `patch:src/greet.ts#L1-L2` → new lines 1–2 (back-links: block 1 of step
`first-the-greeting-takes-a-name` and the node `walk:then-the-command-line-passes-it-on/1/greet`);
`spec:greeting#greet-by-name` → the requirement; `openspec:design#d1` → the decision. The checks pass without
findings (the one file is referenced, and there is a diagram). A comment on `walk:first-the-greeting-takes-a-name/1`
with the quote "falls back to `world`" in version 1 is `same` in version 2 if that block is unchanged.

## Risks / Trade-offs

- **Our own tar** is code we must get right → it is small (ustar, two entry types), has specs for every refusal,
  and the server reads it before anything touches the disk.
- **Mermaid node ids in the SVG** are Mermaid's internals → the web pins Mermaid and has a spec that renders the
  example's diagrams and finds every clickable node (`add-web`).
- **Block numbers shift** when a step gets a paragraph → references to blocks are rare (they are what comments use),
  and comments re-anchor by text (D13).
- **Strict schema** rejects bundles of a newer CLI → `format` is versioned; the server announces the formats it
  reads, and the CLI refuses to publish a newer format than the server's (`add-cli`).

## Decided with the owner

1. **Limits** as in D11.
2. **Assets**: raster screenshots only (png, jpeg, webp, gif; magic bytes checked), never SVG (D3, D11).
3. **Mermaid syntax** is checked by rendering in the web only; the CLI checks `click` lines and node ids (D9).
4. **The patch comes from commits only** (`base..head`); the working tree is never part of a bundle (D5).
