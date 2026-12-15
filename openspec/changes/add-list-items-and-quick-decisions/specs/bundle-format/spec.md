## ADDED Requirements

### Requirement: Options for a quick decision

An option list SHALL be a bullet list whose every item is one line `( ) <words>` or `(*) <words>`; `(*)` SHALL mark
the option the author recommends, at most one per list, and SHALL NOT count as a pick. Nested in a list item an
option list SHALL belong to that item; at the top level of a walkthrough step it SHALL belong to the block right
before it and SHALL NOT be a block of its own; at the top level of an OpenSpec section or of a requirement's own text
it SHALL belong to that section or requirement. Each option SHALL have the id that is the slug of its words. A target
with an option list SHALL be a decision: the index SHALL list its options (id, words, recommended) with the target,
and its text SHALL NOT include the option list.

#### Scenario: An open question with two answers

- **WHEN** item 1 of the design's "Open Questions" holds the nested lines `- ( ) Yes, refuse it` and
  `- (*) No, warn only`
- **THEN** the target `openspec:design#open-questions~1` has the options `yes-refuse-it` "Yes, refuse it" and
  `no-warn-only` "No, warn only" (recommended), and its text is the question alone

#### Scenario: Options under a paragraph of the walkthrough

- **WHEN** a step holds a paragraph, then a top-level option list, then another paragraph
- **THEN** the step has two blocks, and block 1 carries the options

#### Scenario: Plain Markdown still reads

- **WHEN** a document with an option list is rendered by a Markdown renderer that knows nothing of changebook
- **THEN** the options show as a bullet list of `( ) …` and `(*) …` lines under their question
