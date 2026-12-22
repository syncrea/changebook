## ADDED Requirements

### Requirement: The skill says what can be commented on in tables and diagrams

The skill SHALL teach that every table row is a place, so one row holds one point and starts with a name of its own; which
kinds of diagrams have parts that can be commented on, apart from which can carry `click` links; how such places read in
`changebook comments`; and that `changebook refs --items` lists them.

#### Scenario: A sequence diagram for a review

- **WHEN** an agent wants to show a conversation between parts
- **THEN** the skill's table says that a sequence diagram cannot be linked but every participant, message and note can be
  commented on

#### Scenario: A comment on a row arrives

- **WHEN** a thread's place is `design "Context", row 5 ("gantt")`
- **THEN** the agent changes that row in the source and addresses the thread
