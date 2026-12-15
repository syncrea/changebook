## MODIFIED Requirements

### Requirement: The skill triggers for reviews and feedback

The skill's description SHALL make it load when a plan, proposal, design or OpenSpec change is ready for the owner's
review or approval before implementing, when an agent finishes a change for the owner's review, is asked to publish or
update a changebook or bundle, gets feedback or comments on one, or is given a changebook URL; and SHALL NOT make it
load for ordinary commits.

#### Scenario: Ready for review

- **WHEN** an agent working under `orchestrate` has finished its change and is about to report it ready
- **THEN** the skill applies and the agent publishes a bundle and reports its URL

#### Scenario: A plan for approval

- **WHEN** an agent has committed an OpenSpec change and is about to ask the owner to approve it before implementing
- **THEN** the skill applies and the agent publishes the plan as a changebook

### Requirement: The skill teaches setup and the flow

The skill SHALL teach the two environment variables `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` (and `login` as the
alternative), never printing or storing the passphrase, `self-update` when the CLI asks for it, and the flow of one
bundle in phases: the plan as the default first version (`init --plan` → summary and plan walkthrough → `check` →
`publish` → review, where "approve plan" means it may be built), then the build in the same bundle (`phase build`,
`add-patch`, the walkthrough turned into what happened, a note on deviations, `publish`), then feedback rounds and
`status merged`, with the commands. It SHALL say that a plan written for approval is published as a changebook and not
restated in chat beyond a short summary and the URL.

#### Scenario: A machine with the variables set

- **WHEN** an agent follows the skill on a machine where the owner set both variables
- **THEN** it publishes a first version without asking how and without the passphrase appearing in its output

#### Scenario: Plan, then build

- **WHEN** an agent's plan was approved and it has committed the implementation
- **THEN** it continues the same bundle with `changebook phase build` and `add-patch`, and publishes version 2 with a
  note that names any deviation from the plan

## ADDED Requirements

### Requirement: The skill teaches a plan walkthrough

The skill SHALL teach a plan walkthrough: an intro with the problem and what the owner will get; one step per decision,
each with why and a "What this rejects:" line; what will change where, linked to the existing code with `code:`; the
open questions at the end with options and at most one recommended; and a last step "How it will be verified". It
SHALL give a model plan walkthrough.

#### Scenario: Writing a plan

- **WHEN** an agent publishes a plan with three decisions and two open questions
- **THEN** the walkthrough has a step per decision with a "What this rejects:" line, the two questions at the end
  with `( )` options, and a step "How it will be verified"

#### Scenario: The plan becomes the build

- **WHEN** the agent rewrites the plan walkthrough into the build's
- **THEN** each decision keeps its step heading, and the step says where the build departed from the plan

### Requirement: The skill teaches the hand-over of a bundle

The skill SHALL teach that a bundle has one holder at a time and moves between agents and worktrees through the
server: the receiving agent runs `changebook pull <id>` in its own worktree before continuing the bundle, and such a
planned hand-over is no conflict. A publish refused because another version came first, when nobody handed the bundle
over, SHALL mean stopping and telling the owner or the orchestrator.

#### Scenario: The implementing subagent takes over

- **WHEN** under `orchestrate` the planning subagent published version 1, the orchestrator relayed the approval, and
  tells an implementing subagent to build the plan of bundle `add-x`
- **THEN** the subagent runs `changebook pull add-x` in its worktree, builds, and publishes version 2 of the same
  bundle

#### Scenario: An unexpected version

- **WHEN** `publish` refuses because version 3 was published by another agent and nobody handed the bundle over
- **THEN** the agent stops and tells the orchestrator or the owner, and does not pull over its own work
