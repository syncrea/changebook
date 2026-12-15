## MODIFIED Requirements

### Requirement: Diffs and whole files

The Changes tab SHALL show a file tree with change kinds, counts and open-thread marks, and each file's diff unified or
split, with old and new line numbers that are links to their reference, hidden context that can be expanded from the
bundle's files, syntax colours, and a whole-file view of the after (or before) content. Large files and every file
after the fiftieth SHALL start collapsed. Long lines SHALL wrap with a hanging indent instead of scrolling sideways.

#### Scenario: Copying a line reference

- **WHEN** the owner clicks new line number 12 and Shift-clicks 14
- **THEN** "Copy reference" copies `patch:src/guard.ts#L12-L14`

#### Scenario: A long line

- **WHEN** a diff line is wider than the diff
- **THEN** it wraps, and its continuation starts indented past the line's own indentation

#### Scenario: Expanding context

- **WHEN** the owner expands the 30 hidden lines between two hunks
- **THEN** those lines show from the bundle's file with their numbers

#### Scenario: The fifty-first file

- **WHEN** the owner opens the Changes tab of a version that touches 60 small files
- **THEN** the first 50 start open and the last 10 start collapsed, showing their path, change kind and counts

## ADDED Requirements

### Requirement: Files load as they are read

The web SHALL load a version without the texts of its files, and SHALL load a file's diff and contents only when it
is shown: an open file's diff when it comes near the screen, a collapsed file's when the owner opens it, and a
referenced file's when a preview, the context pane or a target's text shows it. Until it arrives, the place SHALL
keep about the height it will take and say that it is loading. A file once shown SHALL stay shown when it scrolls away.

#### Scenario: Opening a collapsed file

- **WHEN** the owner opens the collapsed 300th file of a large change
- **THEN** its diff is loaded then, and nothing of the 299th or the 301st file is loaded

#### Scenario: Scrolling back

- **WHEN** the owner has expanded context in an open file, scrolled far past it and scrolls back
- **THEN** the file shows as it was left, with the context still expanded, and the page did not jump

### Requirement: Going to a file or a line shows it first

Choosing a file in the tree, a line reference, a back-link or a thread SHALL load and show that file before the view
moves to it, so that the view stops at the file or the line even when the files above it have not been shown yet.

#### Scenario: From the tree to a distant file

- **WHEN** the owner picks the 1 500th file in the tree of a change with 2 000 files
- **THEN** the view stops at that file's header with its diff shown

#### Scenario: Revealing a thread on a line

- **WHEN** the owner reveals a thread on `patch:src/z.ts#L40` and `src/z.ts` has not been shown yet
- **THEN** the diff of `src/z.ts` loads and the view stops at new line 40 with the thread's mark
