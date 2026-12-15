## ADDED Requirements

### Requirement: The skill teaches quick decisions

The skill SHALL teach that every list item can be commented and how such places read; how to declare options under a
question (a nested `( )` list, 2 to 6 answers, only where the answers are clear and few, never to ask for approval of
the whole change); when to mark one option `(*)` as recommended (at most one, only with a reason to prefer it, given
in the question's text); that `changebook check` validates them and `changebook refs --items` shows them; and how to
act on a decision: carry the choice out, rewrite the item as decided without its options, and `address` the thread.

#### Scenario: An open question in a design

- **WHEN** the agent writes a design with a question that has two clear answers
- **THEN** it puts the two answers as `( )` lines nested under the question in "Open Questions"

#### Scenario: A preferred answer

- **WHEN** the agent asks a question and has a reason to prefer one of the answers
- **THEN** it marks that answer `(*)` and gives the reason in the question's text

#### Scenario: A decision arrives

- **WHEN** a review holds a decision "No, warn only" on an open question
- **THEN** the agent makes the change, rewrites the question as decided, removes its options, and addresses the
  thread with what it did
