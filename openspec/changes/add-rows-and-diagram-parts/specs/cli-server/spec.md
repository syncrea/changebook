## ADDED Requirements

### Requirement: comments names rows and diagram parts

`changebook comments` SHALL name a table row by its number and its first cell, a message by its number, both ends and its
words, a note by its number and its words, and a participant or entity by its kind and its name, each after the place of
its table or diagram, so an agent finds it in the source without counting.

#### Scenario: A comment on a row

- **WHEN** the owner commented on the third row of a table and the agent lists comments
- **THEN** the place reads `walkthrough step "What the server refuses", table 2, row 3 ("Counter went down")`

#### Scenario: A comment on a message

- **WHEN** the owner commented on the fourth message of a sequence diagram
- **THEN** the place reads `walkthrough step "The browser signs the challenge", diagram 1, message 4 (login page → API:
signature)`
