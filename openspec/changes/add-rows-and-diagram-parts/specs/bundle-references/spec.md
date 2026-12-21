## MODIFIED Requirements

### Requirement: One grammar for references

A reference SHALL be one of `patch:<path>[#L<n>[-L<m>] | #old-L<n>[-L<m>] | #hunk-<n>]`,
`code:<path>[#[old-]L<n>[-L<m>]]`, `spec:<capability>[#<requirement>[/<scenario>][~<item> | ~r<n>]]`,
`openspec:(proposal|design|tasks)[#<anchor>][~<item> | ~r<n>]`,
`walk:<step>[/<block>[/<node> | ~<item> | ~r<n> | ~m<n> | ~n<n>]]` or `asset:<path>`, where `<item>` is a list item's
path (its position from 1 among the target's top-level items, then for a nested item its position in its parent, joined
with `.`, at most six levels), `~r<n>` is a table row, `~m<n>` a message and `~n<n>` a note of a sequence diagram, each
counted from 1. Paths and node ids SHALL be percent-decoded before they are looked up; a node id SHALL hold any
characters, with `/` and `~` encoded. A line range SHALL have its first line not after its last. In `patch:`, `code:` and
`asset:` references `~r<n>`, `~m<n>` and `~n<n>` SHALL be part of the path. The same grammar SHALL be used in Markdown
link destinations, image sources, Mermaid `click` lines and comment anchors.

#### Scenario: Parsing a range

- **WHEN** `patch:src/a%20b.ts#L10-L24` is parsed
- **THEN** the result is the kind `patch`, the path `src/a b.ts`, the new side and the lines 10 to 24

#### Scenario: A reversed range

- **WHEN** `code:src/a.ts#L24-L10` is parsed
- **THEN** the result is the error `bad-reference` with the reason "first line after last"

#### Scenario: Not a reference

- **WHEN** a link destination is `https://example.org/x`
- **THEN** it is an external link and not a reference

#### Scenario: A nested list item

- **WHEN** `openspec:design#open-questions~3.1` is parsed and formatted again
- **THEN** the result is the kind `openspec`, the document `design`, the anchor `open-questions`, the item path
  3, 1, and formatting gives the same string

#### Scenario: An item where none can be

- **WHEN** `walk:the-guard~2` or `patch:src/a.ts~1` is parsed
- **THEN** the result is the error `bad-reference`, saying that items follow a block, an OpenSpec document, section
  or task, a requirement or a scenario

#### Scenario: A table row and a message

- **WHEN** `openspec:design#context~r5` and `walk:login/1~m4` are parsed and formatted again
- **THEN** the results are row 5 of the section `context` and message 4 of block 1 of the step `login`, and formatting
  gives the same strings

#### Scenario: A message where none can be

- **WHEN** `openspec:design#context~m2` or `walk:login~r1` is parsed
- **THEN** the result is the error `bad-reference`

#### Scenario: An id with a space

- **WHEN** `walk:data/1/Delivery%20Address` is parsed and formatted again
- **THEN** the node is `Delivery Address`, and formatting gives the same string

#### Scenario: A file whose name ends like a row

- **WHEN** `patch:notes~r3` is parsed
- **THEN** the result is the kind `patch` with the path `notes~r3`

## ADDED Requirements

### Requirement: Every table row is a target

The index SHALL hold a target of the kind `row` for every body row of every table in the own text of a walkthrough
block, an OpenSpec document, section or task, a requirement and a scenario, tables in list items and quotes included.
Rows SHALL be counted in document order through the whole own text, apart from list items, whose numbers SHALL NOT
change. A header row SHALL NOT be a target. A row's text SHALL be its cells as a reader sees them, and its label SHALL
name its number, its first cell and its parent.

#### Scenario: The third row

- **WHEN** block 2 of the step `what-the-server-refuses` is a table whose third body row starts with "Counter went down"
- **THEN** `walk:what-the-server-refuses/2~r3` resolves to it, labelled with "Row 3" and "Counter went down"

#### Scenario: Two tables and a list in one section

- **WHEN** a design section holds a table with 3 rows, a list with 2 items and a table with 2 rows
- **THEN** the first row of the second table is `~r4`, and the list items are `~1` and `~2`

#### Scenario: Too few rows

- **WHEN** a reference names `~r9` in a block with 4 rows
- **THEN** it does not resolve, with the reason that the block has 4 rows

### Requirement: The parts of a diagram are targets

Whether a kind of diagram can be commented on SHALL be decided apart from whether its nodes can carry `click` links. The
index SHALL hold as nodes the participants of a sequence diagram, the entities of an ER diagram, the services of an
architecture diagram and the named boxes of C4, requirement, kanban and block diagrams, besides those of flowcharts, class
and state diagrams. For a sequence diagram it SHALL also hold every message and every note as targets of the kinds
`message` and `note`, each counted from 1 in source order. A message's text SHALL name both ends as drawn and its words.
What the index holds SHALL be equal to what Mermaid's own parser reads for the sources of the shared fixture.

#### Scenario: Participants with aliases

- **WHEN** a sequence diagram declares `participant P as login page` and sends `P->>A: signature` as its fourth message
- **THEN** `walk:<step>/<block>/P` is labelled "Participant 'login page'", `A` is a participant although it was never
  declared, and `walk:<step>/<block>~m4` has the text "login page → A: signature"

#### Scenario: Words of a frame are no participants

- **WHEN** a sequence diagram holds `loop every minute`
- **THEN** `every` and `minute` are no nodes of that diagram

#### Scenario: Two messages with the same words

- **WHEN** a sequence diagram sends `A-->>W: 404` twice
- **THEN** they are two targets with two numbers

#### Scenario: A click line in a sequence diagram

- **WHEN** a sequence diagram holds a `click` line on a participant
- **THEN** the checks still report the warning `click-not-linkable`
