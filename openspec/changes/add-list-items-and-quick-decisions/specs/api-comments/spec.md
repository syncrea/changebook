## ADDED Requirements

### Requirement: A decision is a comment with a choice

`POST /api/bundles/:id/comments` SHALL also take `choice: { option }`, and then the body MAY be left out. The server
SHALL refuse a choice on a target without options (422 `no-options`), an option id the target does not have in that
version (422 `unknown-option`, with the ids there are), and a choice from an agent's token (422
`choice-from-agent`). It SHALL store the target's options in the anchor and the choice with its words, both taken
from the version's index. A thread SHALL answer its `choice` (option id and words).

#### Scenario: Picking an answer

- **WHEN** the owner picks `no-warn-only` on `openspec:design#open-questions~1` in version 1
- **THEN** a draft thread is made whose anchor holds both options and whose choice is `no-warn-only` "No, warn only"

#### Scenario: An option that is not there

- **WHEN** the choice names `maybe` and the target's options are `yes-refuse-it` and `no-warn-only`
- **THEN** the answer is 422 `unknown-option` listing the two ids

### Requirement: One choice per item

A pick SHALL be refused with 409 `decision-exists` (naming the thread) while the caller has a draft decision on that
target, or an open decision thread is placed on it in that version; a resolved decision SHALL allow a new pick.
`PATCH /api/bundles/:id/comments/:cid` on the caller's own draft SHALL take `{ body?, choice? }` with at least one of
them, so a pick can be changed before sending; deleting the draft withdraws it. After the review is sent the choice
SHALL NOT change.

#### Scenario: Changing the pick before sending

- **WHEN** the owner picked `yes-refuse-it`, then sends `PATCH` with `choice: { option: "no-warn-only" }`
- **THEN** the same draft thread now carries `no-warn-only`

#### Scenario: A second pick

- **WHEN** the owner's draft decision exists on a target and another pick on the same target is posted
- **THEN** the answer is 409 `decision-exists` with that draft's id

#### Scenario: Changing a sent pick

- **WHEN** the review holding a decision was sent and a `PATCH` changes its choice
- **THEN** the answer is 409 `not-a-draft`, as for any thread that is no longer a draft
