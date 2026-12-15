## ADDED Requirements

### Requirement: A plan reads as a plan

The web SHALL show whether a change is a plan or a change: the change page's header and the list SHALL mark a change
whose latest version is a plan "Plan", the status SHALL read "Plan approved" and "Plan · changes requested" for such a
change, and the version picker SHALL tag plan versions "Plan" and an approved plan version "Plan approved".

#### Scenario: A plan waiting for review

- **WHEN** the owner opens a change whose only version is a plan in review
- **THEN** the header shows "Plan" with the status "In review", and the list shows the "Plan" chip beside it

#### Scenario: The build after an approved plan

- **WHEN** version 2 is a build and version 1 a plan approved by the owner
- **THEN** the header shows "Change", and the version picker tags version 1 "Plan approved"

### Requirement: Unchanged files the story refers to open whole

A `code:` reference to a context file SHALL open in the context pane as the whole file with line numbers, the
referenced range highlighted, back-links and docked threads, marked as unchanged by this change; its lines SHALL be
commentable as `code:` ranges. The Changes tab's file tree SHALL list context files in a group of their own after the
touched files.

#### Scenario: Opening code a plan points at

- **WHEN** the owner clicks `code:src/greet.ts#L4-L8` in a plan whose patch does not touch `src/greet.ts`
- **THEN** the pane shows the whole of `src/greet.ts` with lines 4–8 highlighted and says it is unchanged

#### Scenario: Commenting on it

- **WHEN** the owner comments on line 5 of that file in comment mode
- **THEN** the draft's target is `code:src/greet.ts#L5`
