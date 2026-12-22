## MODIFIED Requirements

### Requirement: refs lists list items on request

`changebook refs` SHALL leave list items, table rows, messages and notes out unless `--items` is given; with it, it SHALL
list every one of them with its reference and label, and mark decisions with their options and the recommended one.
Participants and entities SHALL be listed like every node, without `--items`.

#### Scenario: Checking a declared decision

- **WHEN** an agent runs `changebook refs openspec --items` on a bundle whose design asks one open question with two
  options, the second marked `(*)`
- **THEN** the output holds `openspec:design#open-questions~1` with `decision: Yes, refuse it | No, warn only (*)`

#### Scenario: Rows and messages

- **WHEN** an agent runs `changebook refs walk --items` on a walkthrough with a table and a sequence diagram
- **THEN** the output holds a line for each row with its first cells and one for each message with both ends and its words
