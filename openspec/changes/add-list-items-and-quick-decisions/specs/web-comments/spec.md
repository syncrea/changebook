## MODIFIED Requirements

### Requirement: What can be commented

Walkthrough blocks, diagrams and their nodes, diff lines and ranges, file headers, whole-file lines, requirements,
scenarios, OpenSpec sections and tasks, every list item (nested items too) in the rendered Markdown of these, and
the change as a whole SHALL be commentable targets, each with the reference of the format's anchors. A diff range
SHALL lie in one file and on the side of its first line. A list or section whose items are targets SHALL stay
commentable as a whole, by pointer and by keyboard.

#### Scenario: A range of diff lines

- **WHEN** the owner drags from new line 12 to new line 14 of `src/guard.ts`
- **THEN** the composer opens for `patch:src/guard.ts#L12-L14`

#### Scenario: A diagram node

- **WHEN** the owner clicks the node "greet name" in comment mode
- **THEN** the composer opens for that node, labelled "Node 'greet name'"

#### Scenario: The third open question

- **WHEN** the owner clicks the third item of the design's "Open Questions" in comment mode
- **THEN** the composer opens for `openspec:design#open-questions~3`, labelled "Item 3 · Open Questions"

#### Scenario: A nested item in the walkthrough

- **WHEN** the owner clicks the first item nested in item 2 of the list that is block 3 of step `the-guard`
- **THEN** the composer opens for `walk:the-guard/3~2.1`

### Requirement: Selected text becomes a quote

Selecting text inside one target SHALL open the composer with the selection as the quote, in comment mode on release
and outside it through a floating Comment button. A selection whose ends lie in two targets SHALL quote on the
nearest target that holds both ends (two items of one list quote on the list); when no target holds both, it SHALL
open nothing and say why.

#### Scenario: Quoting words

- **WHEN** the owner selects "falls back to `world`" in step 1's paragraph
- **THEN** the composer shows that quote and the comment's anchor holds it with the text around it

#### Scenario: Across two paragraphs

- **WHEN** a selection starts in one paragraph and ends in the next
- **THEN** no composer opens and a hint says to select within one part

#### Scenario: Across two items of one list

- **WHEN** a selection starts in item 1 and ends in item 2 of the list that is block 2 of a step
- **THEN** the composer opens for that block with the selection as its quote

## ADDED Requirements

### Requirement: Quick decisions are picked in place

Where a target has options, the web SHALL show a control with the options in place of the option list, in and
outside comment mode, usable by keyboard (a radio group); the option the author recommends SHALL carry a quiet "recommended" mark
that is not the owner's pencil and is not a pick. Picking an option SHALL make a draft thread on that target
with the choice and mark the option as picked (a draft); picking another option SHALL change that draft; picking the
picked option again SHALL withdraw it; a note SHALL be addable through the composer. Once sent, the control SHALL
show the choice read-only. A thread with a choice SHALL show the picked option in its card and in the review dialog.

#### Scenario: Picking and changing

- **WHEN** the owner clicks "Yes, refuse it" under the first open question, then "No, warn only"
- **THEN** there is one draft thread on `openspec:design#open-questions~1` with the choice "No, warn only", the
  control shows it picked as a draft, and the feedback bar counts one comment

#### Scenario: A recommended option

- **WHEN** the agent marked "No, warn only" with `(*)` and nobody has picked yet
- **THEN** the control is open, and "No, warn only" shows "recommended" in Mist beside its words

#### Scenario: Withdrawing

- **WHEN** the owner clicks the picked option again
- **THEN** the draft is deleted and the control is open again

#### Scenario: After sending

- **WHEN** the review holding the pick was sent
- **THEN** the control shows "No, warn only" as sent and does not take another pick

### Requirement: Open decisions are counted

For the version shown, the web SHALL count the decisions that have no decision thread placed on them (a draft of
this session counts as answered) and show the count in the feedback bar and the comment-mode banner, an "Open
decisions" group first in the Feedback tab that jumps to each control, and a line in the review dialog that does not
block sending.

#### Scenario: Two of three open

- **WHEN** a version has three decisions and the owner picked one
- **THEN** the feedback bar says "2 open decisions" and the Feedback tab lists the two
