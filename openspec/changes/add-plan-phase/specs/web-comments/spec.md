## MODIFIED Requirements

### Requirement: Sending feedback

While drafts exist, the view SHALL show how many and offer a dialog that lists them, takes an overall text and a verdict
(request changes, approve, comment only) and sends them as one review. Approving SHALL also be possible without
drafts. On a plan version the verdicts SHALL read "Approve plan" (the agent may build it), "Request changes" (the agent
revises the plan) and "Comment only", and the header's button SHALL read "Approve plan"; on a build version they SHALL
read as before.

#### Scenario: Requesting changes

- **WHEN** the owner sends three drafts with the verdict "Request changes" and a text
- **THEN** the drafts become one review, the status shows "changes requested", and the bar disappears

#### Scenario: Approving a plan

- **WHEN** the owner opens the review dialog on a plan version
- **THEN** the verdicts read "Request changes", "Approve plan" and "Comment only", and the hint of "Approve plan" says
  the agent may build it
