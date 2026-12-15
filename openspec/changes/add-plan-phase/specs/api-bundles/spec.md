## ADDED Requirements

### Requirement: The phase of a change

The server SHALL read bundles of formats 1 and 2 and announce both in `GET /api/meta`. It SHALL answer each version's
phase (`plan` or `build`, `build` for format 1) in a change's details, and the phase of the latest version in the
change's summary in the list and the details. The status rules SHALL stay as they are: a review on a plan version sets
`approved` or `changes-requested` by its verdict, and `approvedVersion` names the plan version.

#### Scenario: An approved plan

- **WHEN** version 1 is a plan and the owner sends a review with the verdict approve on it
- **THEN** the change's summary has status `approved`, phase `plan` and `approvedVersion` 1

#### Scenario: The build follows

- **WHEN** version 2 is published with `phase: build` after the plan was approved
- **THEN** the summary has status `in-review` and phase `build`, and version 1 is listed with phase `plan`
