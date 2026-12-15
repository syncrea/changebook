## ADDED Requirements

### Requirement: A bundle has a fixed layout

A bundle SHALL be a folder holding `bundle.json`, `walkthrough.md`, `changes.patch` and `files/`, and MAY hold
`openspec/` (with `proposal.md`, `design.md`, `tasks.md`, `specs/<capability>/spec.md`) and `assets/`. Any other
file or folder SHALL be a finding of the checks. Paths SHALL NOT contain `..` segments, a leading `/`, a backslash
or a control character.

#### Scenario: The minimal bundle

- **WHEN** a folder holds a valid `bundle.json`, a `walkthrough.md` with a title and one step, a `changes.patch`
  that modifies one file, and that file under `files/before/` and `files/after/`
- **THEN** reading it succeeds and the checks report no error

#### Scenario: A stray file

- **WHEN** the folder also holds `notes.txt`
- **THEN** the checks report the error `unexpected-file` for `notes.txt`

### Requirement: bundle.json is strict and versioned

`bundle.json` SHALL match the schema of format 1: `format`, `id`, `version`, `title`, `summary`, `repo`, `base`,
`head`, `author`, `status`, `createdAt`, `files`, `tool`, and optionally `openspec`, `versionNote`, `addresses`.
Unknown fields SHALL be an error. `id` SHALL match `^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$`; `base` and `head`
SHALL be 40 hexadecimal characters; `status` SHALL be `draft` or `in-review`. From version 2 on, `versionNote`
SHALL be present. A reader SHALL refuse a `format` it does not know.

#### Scenario: An unknown field

- **WHEN** `bundle.json` holds `"titel": "x"` besides its fields
- **THEN** reading answers the error `schema` naming the field `titel`

#### Scenario: A second version without a note

- **WHEN** `version` is 2 and `versionNote` is missing
- **THEN** reading answers the error `schema` naming `versionNote`

#### Scenario: A newer format

- **WHEN** `format` is 2
- **THEN** reading answers the error `unknown-format` and reads nothing else

### Requirement: The file list matches the patch and the files

Every file in `changes.patch` SHALL have exactly one entry in `bundle.json` `files` with the same path, old path,
change kind and binary flag, and every entry SHALL have its file in the patch. An entry's `before` and `after`
SHALL say whether `files/before/<old path or path>` and `files/after/<path>` exist, and a text file SHALL be left
out only with `omitted: "too-large"`. Applying the patch's hunks of a text file to its before-content SHALL give its
after-content byte for byte.

#### Scenario: A file the patch does not touch

- **WHEN** `files` lists `src/x.ts` and the patch has no `src/x.ts`
- **THEN** the checks report `files-mismatch` for `src/x.ts`

#### Scenario: After-content that does not follow from the patch

- **WHEN** `files/after/src/a.ts` differs from the before-content with the hunks applied
- **THEN** the checks report `patch-mismatch` for `src/a.ts` with the first differing line

#### Scenario: A renamed file

- **WHEN** the patch renames `src/login.ts` to `src/old-login.ts` with changes
- **THEN** the entry has `path: src/old-login.ts`, `oldPath: src/login.ts`, `change: renamed`, and the files are
  `files/before/src/login.ts` and `files/after/src/old-login.ts`

### Requirement: The patch parser reads git's diff output

The patch parser SHALL read the output of `git diff --no-color --no-ext-diff --find-renames --full-index`: file
headers, new, deleted, renamed and copied files, mode changes, binary files, C-quoted paths, hunks with section
text, and `\ No newline at end of file`, and SHALL give every hunk line its kind and its old and new line numbers.

#### Scenario: A path with an umlaut

- **WHEN** git writes the header `diff --git "a/sp\303\244ce.ts" "b/sp\303\244ce.ts"`
- **THEN** the file's path is `späce.ts`

#### Scenario: Line numbers

- **WHEN** a hunk `@@ -10,4 +10,5 @@` has a context line, a deleted line, two added lines and two context lines
- **THEN** the deleted line has old number 11, the added lines new numbers 11 and 12, the last context line old 13
  and new 14

### Requirement: The walkthrough has a title, an intro and steps

`walkthrough.md` SHALL start with exactly one `#` heading (the title). The text before the first `##` heading SHALL
be the step `intro`; every `##` heading SHALL start a step named by its slug. The top-level Markdown tokens of a
step SHALL be its blocks, numbered from 1; a fenced code block with the info string `mermaid` SHALL be a diagram
block.

#### Scenario: Steps and blocks

- **WHEN** the walkthrough is a title, one intro paragraph, `## First the guard` with a paragraph, a diagram and a
  list, and `## Then the passkey` with one paragraph
- **THEN** the steps are `intro` (1 block), `first-the-guard` (3 blocks, block 2 a diagram) and `then-the-passkey`
  (1 block)

#### Scenario: No title

- **WHEN** the walkthrough starts with a paragraph
- **THEN** the checks report `walkthrough-title`

### Requirement: Archives are deterministic and read defensively

Packing SHALL write a gzip'd ustar archive of the bundle's content without a leading folder, entries sorted by
path, files 0644, folders 0755, owner 0, mtime 0, so the same bundle always gives the same bytes. Reading SHALL
accept only regular files and folders and SHALL refuse, before writing anything, an archive with a symbolic or hard
link, a device, a path with `..`, a leading `/` or a backslash, a duplicate entry, or one beyond the limits.

#### Scenario: The same bundle packs to the same bytes

- **WHEN** the example bundle is packed twice, once after touching every file's mtime
- **THEN** both archives have the same SHA-256

#### Scenario: A symbolic link

- **WHEN** an archive holds `files/after/x` as a symbolic link to `/etc/passwd`
- **THEN** reading answers the error `archive-entry-type` and no file is written

#### Scenario: A gzip bomb

- **WHEN** an archive of 1 MiB unpacks to more than 100 MiB
- **THEN** reading stops at the limit and answers `too-large` with the limit named

### Requirement: Limits are shared constants

The limits of a bundle (compressed and unpacked size, entries, touched files, patch size, file size, document size,
asset size and type, diagram size, number of references, path length) SHALL be constants of the format library that
the checks and the server's reading both use. A file under `files/` larger than its limit SHALL be left out and
marked `omitted: "too-large"` instead of making the bundle fail.

#### Scenario: A large generated file

- **WHEN** a touched `package-lock.json` is 3 MiB
- **THEN** the bundle lists it with `omitted: "too-large"`, holds its hunks in the patch, and the checks report a
  warning, not an error

### Requirement: The library runs in a browser

Everything the format library exports from its root entry SHALL run without Node built-ins; the archive code SHALL
be exported only from the subpath `archive`.

#### Scenario: Import in a browser environment

- **WHEN** a spec in a jsdom environment imports the root entry and indexes the example bundle
- **THEN** it succeeds without loading any `node:` module
