## MODIFIED Requirements

### Requirement: An anchor names a version, a target and what was there

A comment's anchor SHALL hold the version it was made on, a target (a reference, or `bundle` for the change as a
whole), optionally a quote of selected text (exact text with up to 32 characters before and after), a snapshot
of the target's text in that version, and, when the target is a decision, its options (id, words, and
which one the author recommends) in that version. Targets SHALL be: a walkthrough step or block, a diagram node, a diff line range on one side of one file, a
file's diff, a range of a whole file, a delta spec, requirement or scenario, an OpenSpec heading section or task, a
list item of any of these that has Markdown, and the bundle. An anchor SHALL never change after the comment is made.

#### Scenario: A comment on two diff lines

- **WHEN** a person comments on new lines 12–13 of `src/guard.ts` in version 2
- **THEN** the anchor is version 2, target `patch:src/guard.ts#L12-L13`, and the snapshot is the text of those two lines

#### Scenario: A comment on selected words

- **WHEN** a person selects "checks the key twice" in block 3 of step `guard`
- **THEN** the anchor's target is `walk:guard/3` and its quote holds that text with the text around it

#### Scenario: A target that does not exist

- **WHEN** a comment names `patch:src/none.ts#L1` in a version without that file
- **THEN** the anchor is refused with `unresolved-reference`

#### Scenario: A comment on an open question

- **WHEN** a person comments on the second item of the design's "Open Questions", which has two options
- **THEN** the anchor's target is `openspec:design#open-questions~2`, the snapshot is the item's text without the
  options, and the anchor holds both options

## ADDED Requirements

### Requirement: Anchors on list items follow the item

Placing an anchor on a list item SHALL first place its parent as for any target, then answer `same` when the item at
the same path has the snapshot's text; `moved` when an item with that text is elsewhere in the placed parent
(nearest to the old path first), else in another target of the same document or step; `changed` at the item of the
placed parent whose words are most similar to the snapshot, if that similarity is at least 0.6, else at the same path
if it resolves; and `outdated` otherwise. When the anchor holds options and the placed item's options differ, the
result SHALL be at most `changed`.

#### Scenario: An item inserted above

- **WHEN** version 2 inserts a new first item above the commented item `~2` and leaves its text as it was
- **THEN** the anchor is `moved` to `~3`

#### Scenario: An item reworded while another is inserted above

- **WHEN** version 2 inserts an item above the commented item `~2` and changes one word of it
- **THEN** the anchor is `changed` at `~3`, not at the new `~2`

#### Scenario: The question was decided and its options removed

- **WHEN** version 2 rewrites the item as "Decided: warn only." without its option list
- **THEN** an anchor with options on that item is `changed`
