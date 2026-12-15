## ADDED Requirements

### Requirement: refs lists list items on request

`changebook refs` SHALL leave list items out unless `--items` is given; with it, it SHALL list every item target
with its reference and label, and mark decisions with their options and the recommended one.

#### Scenario: Checking a declared decision

- **WHEN** an agent runs `changebook refs openspec --items` on a bundle whose design asks one open question with two
  options, the second marked `(*)`
- **THEN** the output holds `openspec:design#open-questions~1` with `decision: Yes, refuse it | No, warn only (*)`
