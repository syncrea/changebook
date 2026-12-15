## MODIFIED Requirements

### Requirement: The plugin ships the skill and the CLI

The plugin SHALL be the folder `plugin/` of this repository with a Claude Code manifest and an Agent Plugins manifest,
both named `changebook` with the product's version, the skill `changebook`, and the bundled CLI as `bin/changebook`.
In Claude Code the CLI SHALL be on the `PATH` with the plugin enabled; in other agents the skill SHALL reach it on the
`PATH` or through npm. The repository's own marketplace SHALL list the plugin from `./plugin`; the owner's marketplace
MAY keep listing it with a `git-subdir` source on that folder.

#### Scenario: Installing the plugin

- **WHEN** someone runs `/plugin marketplace add syncrea/changebook` and `/plugin install changebook@changebook` in
  Claude Code
- **THEN** a new session has the skill, and `changebook --version` in the Bash tool prints the plugin's version

#### Scenario: A release

- **WHEN** a release bumps the version and the owner updates the plugin
- **THEN** the agents' `changebook` is the new CLI and the skill describes it

### Requirement: The skill teaches setup and the flow

The skill SHALL teach finding the CLI (`changebook`, else `npm i -g @syncrea/changebook` once or
`npx -y @syncrea/changebook` per command), the local setup (the owner runs `changebook serve`; the agent asks for it when
the CLI reports no server, and does not start it), the two environment variables `CHANGEBOOK_URL` and
`CHANGEBOOK_PASSPHRASE` (and `login` as the alternative) for a server elsewhere, never printing or storing the
passphrase, `self-update` when the CLI asks for it, and the flow of one bundle in phases: the plan as the default first
version (`init --plan` → summary and plan walkthrough → `check` → `publish` → review, where "approve plan" means it may
be built), then the build in the same bundle (`phase build`, `add-patch`, the walkthrough turned into what happened, a
note on deviations, `publish`), then feedback rounds and `status merged`, with the commands. It SHALL say that a plan
written for approval is published as a changebook and not restated in chat beyond a short summary and the URL. It SHALL
name an agent's own feature only where that agent is meant.

#### Scenario: A machine with the variables set

- **WHEN** an agent follows the skill on a machine where the owner set both variables
- **THEN** it publishes a first version without asking how and without the passphrase appearing in its output

#### Scenario: A local server and nothing set

- **WHEN** an agent other than Claude Code follows the skill on a machine where `changebook serve` runs and
  `changebook` is not on the `PATH`
- **THEN** it publishes with `npx -y @syncrea/changebook` without asking for any setup

#### Scenario: Plan, then build

- **WHEN** an agent's plan was approved and it has committed the implementation
- **THEN** it continues the same bundle with `changebook phase build` and `add-patch`, and publishes version 2 with a
  note that names any deviation from the plan

### Requirement: The skill teaches the feedback loop

The skill SHALL teach waiting for sent feedback rounds after each publish in the first way the agent has: a long
`comments --wait` as a background command when the agent is woken as it ends (Claude Code, Pi with a background
extension), so the session continues when the review arrives; otherwise a bounded foreground `comments --wait` within
the agent's command time limit; otherwise ending the turn with the URL and asking the owner to say so when the review
is sent, and starting the next turn with `comments`. It SHALL teach reading every thread with its place, changing the
code and the story where needed, answering every thread (`address` for those the next version answers, which
publishing resolves; `reply`/`resolve` for questions), never resolving a thread that was neither changed nor answered,
and publishing the next version with a short note of what changed. It SHALL treat a review's overall comment like a
thread, whatever the verdict: an approve that carries an overall comment or open threads is worked through like any
review; only an approve with neither means waiting for the merge.

#### Scenario: The review arrives hours later

- **WHEN** the agent is Claude Code, has published a version, and the owner reviews it three hours later, the session
  still open
- **THEN** the agent had started `changebook comments --wait` as a background command and ended its turn; Claude
  Code continued the session when the wait printed the review, and the agent worked through it without being asked

#### Scenario: An agent that cannot be woken

- **WHEN** the agent has no background command that wakes it, and the owner does not review within its foreground wait
- **THEN** the agent ends its turn with the URL and a line asking the owner to say when the review is sent, and on the
  next turn reads the review with `changebook comments` first

#### Scenario: Two comments and a question

- **WHEN** a review holds two change requests and one question
- **THEN** the agent publishes the next version addressing the two with replies that link the changed lines, and
  answers the question with a reply

#### Scenario: An approve with decisions in its overall comment

- **WHEN** the owner approves with an overall comment that decides two open questions and no thread
- **THEN** the agent acts on both decisions (changing the code, the story or the spec as they ask) and publishes the
  next version with a note that says so, instead of waiting for the merge
