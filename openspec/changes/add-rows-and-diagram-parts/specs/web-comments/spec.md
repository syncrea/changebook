## MODIFIED Requirements

### Requirement: What can be commented

Walkthrough blocks, diagrams and their nodes, the messages and notes of sequence diagrams, diff lines and ranges, file
headers, whole-file lines, requirements, scenarios, OpenSpec sections and tasks, every list item (nested items too) and
every table row in the rendered Markdown of these, and the change as a whole SHALL be commentable targets, each with the
reference of the format's anchors. A diff range SHALL lie in one file and on the side of its first line. A list, table,
diagram or section whose parts are targets SHALL stay commentable as a whole, by pointer and by keyboard; a table's
header row SHALL pick the whole.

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

#### Scenario: A table row

- **WHEN** the owner clicks the row "Counter went down" of a table in the walkthrough in comment mode
- **THEN** that row alone is picked, and the composer is labelled "Row 3 'Counter went down'" with the step's name

#### Scenario: The whole table

- **WHEN** the owner clicks the header row of that table
- **THEN** the composer opens for the block

## ADDED Requirements

### Requirement: The parts of a sequence diagram are picked where they are drawn

In comment mode the owner SHALL be able to pick a participant by its box at the top, and by its box at the bottom where
Mermaid names it; a message by its words, its arrow and the space between them; and a note by its box. A participant SHALL
have one pin, at its top box, and one stop of the Tab key. The web SHALL mark the messages (and likewise the notes) of a
diagram only when their number, and for messages the two ends of every one, are the same in the drawn SVG and in the
index; otherwise none of them SHALL be a target, and the diagram SHALL stay commentable as a whole.

#### Scenario: A message

- **WHEN** the owner points between the words "signature" and their arrow
- **THEN** a pencil rectangle encloses both, labelled "Message 4 'signature'", and a click opens the composer for it

#### Scenario: The box at the bottom

- **WHEN** the owner clicks the lower box of the participant "API" and adds a comment
- **THEN** the comment is on the participant, and its pin is at the upper box

#### Scenario: Drawing and source do not agree

- **WHEN** Mermaid draws five messages and the index holds four
- **THEN** no message is a target, and a click on an arrow opens the composer for the whole diagram

#### Scenario: A bundle that writes marks itself

- **WHEN** a diagram's source tries to bring `data-cb-target` into the SVG
- **THEN** the attribute is removed and nothing is marked by it

### Requirement: Rows and messages can be hit with a finger

On phones a tap SHALL pick the row, message, note or box under it, while scrolling picks nothing. A sequence diagram SHALL
NOT be drawn below three quarters of its own size there; it SHALL scroll sideways instead. Pins in a diagram SHALL stay at
their part when the diagram is scrolled sideways.

#### Scenario: Tapping a message

- **WHEN** the owner taps the message "signature" on a phone in comment mode
- **THEN** the composer opens for that message, which is tinted above the composer

#### Scenario: A wide diagram

- **WHEN** a sequence diagram is 1000 px wide by itself
- **THEN** a phone draws it at least 750 px wide, and every message with words is at least 24 px high
