## ADDED Requirements

### Requirement: Option lists are checked

The checks SHALL report as errors: a list that mixes `( )` or `(*)` items with other items (`option-list-mixed`), an
option list with nothing before it to answer or inside a scenario (`option-list-orphan`), a second option list for
the same target (`option-list-twice`), fewer than 2 or more than 6 options (`option-count`), two options with the
same id (`option-duplicate`), an option that is empty, longer than 80 characters, or holds a link, an image or a
nested list (`option-text`), and more than one `(*)` in one list (`option-recommended`). An option written as `(x)`
SHALL be a warning (`option-marked`): options are never pre-picked.

#### Scenario: One option only

- **WHEN** an open question holds the single line `- ( ) Yes`
- **THEN** the checks report the error `option-count` at that line

#### Scenario: A list that is half options

- **WHEN** a list holds `- ( ) In memory` and `- On disk, see D3`
- **THEN** the checks report the error `option-list-mixed`

#### Scenario: Two recommendations

- **WHEN** an option list holds `- (*) In memory` and `- (*) On disk`
- **THEN** the checks report the error `option-recommended`
