## MODIFIED Requirements

### Requirement: An anchor names a version, a target and what was there

A comment's anchor SHALL hold the version it was made on, a target (a reference, or `bundle` for the change as a
whole), optionally a quote of selected text (exact text with up to 32 characters before and after), a snapshot
of the target's text in that version, and, when the target is a decision, its options (id, words, and
which one the author recommends) in that version. Targets SHALL be: a walkthrough step or block, a node, a message or a
note of a diagram, a diff line range on one side of one file, a file's diff, a range of a whole file, a delta spec,
requirement or scenario, an OpenSpec heading section or task, a list item or a table row of any of these that has
Markdown, and the bundle. An anchor SHALL never change after the comment is made.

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

#### Scenario: A comment on a message

- **WHEN** a person comments on the fourth message of the sequence diagram that is block 1 of the step `login`
- **THEN** the anchor's target is `walk:login/1~m4` and the snapshot names both participants and the words

## ADDED Requirements

### Requirement: Anchors on rows, messages and notes follow by comparing the lists

Placing an anchor on a table row, a message or a note SHALL first place its parent as for any target, then compare the
parent's whole list in both versions in order. It SHALL answer `same` (or `moved` when the number changed) for the
equal entry the comparison pairs it with; else `moved` for an equal entry elsewhere in that list, and for a row also
in another table of the same document or step when the earlier version had it nowhere else; else `changed` for the
only row with the same first cell; else `changed` for the most similar unpaired entry with a word similarity of at
least 0.6, one between the same neighbours first; else `changed` for the one new entry between unchanged neighbours;
else `outdated`. A message SHALL be placed as `changed` only on a message that shares at least one end with it. An
anchor SHALL NOT be placed by its number alone, nor on an entry that fits another entry of the earlier version better.
Anchors on list items SHALL be placed as before.

#### Scenario: A row inserted above

- **WHEN** version 2 inserts a row above the commented row `~r3` and leaves that row as it was
- **THEN** the anchor is `moved` to `~r4`

#### Scenario: A row with other cells

- **WHEN** version 2 rewrites every cell of the commented row but the first, which no other row has
- **THEN** the anchor is `changed` at that row

#### Scenario: A deleted row

- **WHEN** version 2 deletes the commented row and leaves the others
- **THEN** the anchor is `outdated`, not placed on the next row

#### Scenario: A deleted row beside a similar one

- **WHEN** version 2 deletes the commented row and changes one word of a similar row
- **THEN** the anchor is `outdated`, not placed on the similar row

#### Scenario: The second of two equal messages

- **WHEN** the commented message is the second "404" from the API to the page, and version 2 adds a message at the top
- **THEN** the anchor is `moved` to the second "404", not to the first

#### Scenario: A message with other words

- **WHEN** version 2 changes "404" to "not found" between the same two neighbours and participants
- **THEN** the anchor is `changed` at that message

### Requirement: A participant is followed by its id, then by its name

To compare messages and notes, the participants of two versions SHALL be paired by id, and those left over by the name
they show when exactly one on each side has it. Messages whose words are equal and whose ends are paired SHALL be
equal, whatever the participants are called. An anchor on a node SHALL follow its id in the block that continues its
diagram, else its id in another diagram of the step, else the only new node of that step with the same name.

#### Scenario: A participant gets another name

- **WHEN** version 2 changes `participant W as Web app` to `participant W as Browser` and nothing else
- **THEN** a comment on a message from `W` is `same`, and a comment on the participant is `changed`

#### Scenario: A participant gets another id

- **WHEN** version 2 changes `participant P as login page` to `participant Page as login page` and uses `Page` in every
  message
- **THEN** a comment on that participant is `moved` to `/Page`, and comments on its messages are `same`
