## ADDED Requirements

### Requirement: An anchor names a version, a target and what was there

A comment's anchor SHALL hold the version it was made on, a target (a reference, or `bundle` for the change as a
whole), optionally a quote of selected text (exact text with up to 32 characters before and after), and a snapshot
of the target's text in that version. Targets SHALL be: a walkthrough step or block, a diagram node, a diff line
range on one side of one file, a file's diff, a range of a whole file, a delta spec, requirement or scenario, an
OpenSpec heading section or task, and the bundle. An anchor SHALL never change after the comment is made.

#### Scenario: A comment on two diff lines

- **WHEN** a person comments on new lines 12–13 of `src/guard.ts` in version 2
- **THEN** the anchor is version 2, target `patch:src/guard.ts#L12-L13`, and the snapshot is the text of those two lines

#### Scenario: A comment on selected words

- **WHEN** a person selects "checks the key twice" in block 3 of step `guard`
- **THEN** the anchor's target is `walk:guard/3` and its quote holds that text with the text around it

#### Scenario: A target that does not exist

- **WHEN** a comment names `patch:src/none.ts#L1` in a version without that file
- **THEN** the anchor is refused with `unresolved-reference`

### Requirement: Anchors are placed into later versions

Placing an anchor from its version into a later one SHALL answer `same` (the target resolves and its text equals the
snapshot), `moved` with the new reference (the snapshot's text is found elsewhere: lines in the same file, following
renames, nearest to the old place; a block with equal text, in the same step first; a node with the same id in a
step with the same slug), `changed` (the target still resolves but its text differs), or `outdated` (none of these).
A quote SHALL be searched in the placed target; if it is not found there, `same` and `moved` SHALL become `changed`.
Placing SHALL be deterministic and SHALL NOT depend on anything but the two versions and the anchor.

#### Scenario: Lines shifted by an insertion above

- **WHEN** version 3 inserts five lines above lines 12–13 of `src/guard.ts` and leaves them as they were
- **THEN** the anchor of version 2 is `moved` to `patch:src/guard.ts#L17-L18`

#### Scenario: The commented lines were rewritten

- **WHEN** version 3 replaces lines 12–13 with other text in the same hunk
- **THEN** the anchor is `changed` at `patch:src/guard.ts#L12-L13`

#### Scenario: The step was removed

- **WHEN** version 3 has no step `guard` and no block with the snapshot's text
- **THEN** an anchor on `walk:guard/3` is `outdated`

#### Scenario: A renamed file

- **WHEN** version 3 renames `src/guard.ts` to `src/auth/guard.ts` with the commented lines unchanged
- **THEN** the anchor is `moved` to a reference on `src/auth/guard.ts`
