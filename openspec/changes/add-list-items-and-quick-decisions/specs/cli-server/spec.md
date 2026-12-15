## MODIFIED Requirements

### Requirement: comments shows feedback where it sits

`changebook comments [--state <state>] [--version <n>] [--json]` SHALL print the threads placed into the latest (or
given) version, each with a place an agent can open (file and lines, or walkthrough step and block, or spec and
requirement, or a list item with its parent: `design "Open Questions", item 3`), the placement (`moved from …`,
`changed since vN`, `outdated`), the quote, for a decision its question, every option, the one the author
recommended and the one that was picked, the body and the replies. `--json` SHALL add to each thread with a choice a
`decision` with the question, the options (each with `recommended` and `chosen`), the chosen and the recommended
option.

#### Scenario: A comment on a diff line

- **WHEN** the owner commented on new lines 12–13 of `src/guard.ts` in version 1 and the agent lists comments
- **THEN** the thread is printed with `src/guard.ts:12-13`, the comment's text and its author

#### Scenario: A decision on an open question

- **WHEN** the owner picked "No, warn only", which the agent had marked `(*)`, on the first open question of the
  design and sent the review
- **THEN** the thread is printed with `design "Open Questions", item 1`, the question, `( ) Yes, refuse it` and
  `(x) No, warn only` marked as picked and recommended, and the owner's note

#### Scenario: A decision as JSON

- **WHEN** the agent runs `changebook comments --json`
- **THEN** that thread holds `choice`, `anchor.options` and `decision.chosen` `no-warn-only`, and that option has
  `recommended: true`
