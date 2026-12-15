## MODIFIED Requirements

### Requirement: The index knows targets, references and back-links

Indexing a bundle SHALL answer every target with its reference, a label for people and its text; every reference
made with its place and its resolution; and for every target the places that refer to it, including references to a
line range that contains the target's lines.

#### Scenario: Back-links of a diff line

- **WHEN** step `guard` links `patch:src/guard.ts#L10-L24` and a diagram node links `patch:src/guard.ts#L12`
- **THEN** the back-links of new line 12 of `src/guard.ts` are the block in step `guard` and the diagram node

#### Scenario: A file target's text comes from the file

- **WHEN** the text of `code:src/guard.ts#L12-L14` is asked for in a bundle that touches `src/guard.ts`
- **THEN** it is lines 12 to 14 of the after content of `src/guard.ts`, read from that file's parts

## ADDED Requirements

### Requirement: The stored index summarizes touched files

The stored index SHALL hold, per touched file, a summary in place of its diff and contents: path, change kind, former
path, binary or omitted, added and deleted counts, hunk headers, runs of changed lines, rows its diff shows, line
counts of its contents, a hash of its final content and its byte range in `changes.patch`; per context file, its line
count. Diff, hunk, run and `code:` targets SHALL NOT be stored with their text.

#### Scenario: A large change stays small

- **WHEN** a version touches 2 000 files of 100 changed lines each
- **THEN** its stored index holds no diff line and no file content, and is less than a tenth of the size of `changes.patch`

#### Scenario: The summary knows the diff's height

- **WHEN** a file's diff has two hunks of 7 and 12 lines
- **THEN** its summary holds the two hunk headers and 19 rows

### Requirement: A reference is located without the file's text

Locating a reference SHALL answer from the stored index alone whether it resolves, its kind, label, path and lines,
or why it does not resolve with suggestions. Reading the text of a diff, hunk, run or `code:` target SHALL need only
the parts of that one file.

#### Scenario: Locating lines past the end of a file

- **WHEN** `code:src/guard.ts#L40-L45` is located and the summary says `src/guard.ts` has 30 lines after the change
- **THEN** it does not resolve, with the same reason as when the full file is read

#### Scenario: A label without the diff

- **WHEN** `patch:src/guard.ts#hunk-2` is located
- **THEN** it resolves with its path and a label that names the hunk's lines, and no diff line was read
