## ADDED Requirements

### Requirement: The plugin ships the skill and the CLI

The plugin SHALL be the folder `plugin/` of this repository with a manifest named `changebook` whose version equals
the CLI's, the skill `changebook`, and the bundled CLI as `bin/changebook`, so that an agent with the plugin enabled can
run `changebook` without installing anything else. The owner's marketplace SHALL list it with a `git-subdir` source on
that folder.

#### Scenario: Installing the plugin

- **WHEN** the owner runs `claude plugin install changebook@syncrea` on a machine with access to the repository
- **THEN** a new session has the skill, and `changebook --version` in the Bash tool prints the plugin's version

#### Scenario: A release

- **WHEN** a release bumps the version and the owner updates the plugin
- **THEN** the agents' `changebook` is the new CLI and the skill describes it

### Requirement: The skill triggers for reviews and feedback

The skill's description SHALL make it load when an agent finishes a change for the owner's review, is asked to
publish or update a changebook or bundle, gets feedback or comments on one, or is given a changebook URL; and SHALL
NOT make it load for ordinary commits.

#### Scenario: Ready for review

- **WHEN** an agent working under `orchestrate` has finished its change and is about to report it ready
- **THEN** the skill applies and the agent publishes a bundle and reports its URL

### Requirement: The skill teaches setup and the flow

The skill SHALL teach the two environment variables `CHANGEBOOK_URL` and `CHANGEBOOK_PASSPHRASE` (and `login` as the
alternative), never printing or storing the passphrase, `self-update` when the CLI asks for it, and the flow `init` →
summary and walkthrough → `check` → `publish` → feedback → `status merged`, with the commands.

#### Scenario: A machine with the variables set

- **WHEN** an agent follows the skill on a machine where the owner set both variables
- **THEN** it publishes a first version without asking how and without the passphrase appearing in its output

### Requirement: The skill teaches a progressive walkthrough

The skill SHALL teach telling the change in the order it was built or should be understood, one idea per step with a
heading that says what happens, why over what, references at exact lines found with `changebook refs`, diagrams
wherever they help (which type for what, size, `click` links), an overview at the start, and how it was verified at
the end; with the example bundle as a model.

#### Scenario: A change touching twelve files

- **WHEN** an agent writes the walkthrough for a change of twelve files
- **THEN** the steps follow the story, not the file list, at least one diagram has linked nodes, and `check` reports
  no `unreferenced-files` warning or explains in the last step why a file is not mentioned

### Requirement: The skill teaches the feedback loop

The skill SHALL teach waiting for sent feedback rounds in the background (a long `comments --wait` run as a
background command after each publish, so the session continues when the review arrives), reading every thread with its place, changing the code and the
story where needed, answering every thread (`address` for those the next version answers, which publishing resolves;
`reply`/`resolve` for questions), never resolving a thread that was neither changed nor answered, and publishing the
next version with a short note of what changed. It SHALL treat a review's overall comment like a thread, whatever the
verdict: an approve that carries an overall comment or open threads is worked through like any review; only an
approve with neither means waiting for the merge.

#### Scenario: The review arrives hours later

- **WHEN** the agent has published a version and the owner reviews it three hours later, the session still open
- **THEN** the agent had started `changebook comments --wait` as a background command and ended its turn; Claude
  Code continued the session when the wait printed the review, and the agent worked through it without being asked

#### Scenario: Two comments and a question

- **WHEN** a review holds two change requests and one question
- **THEN** the agent publishes the next version addressing the two with replies that link the changed lines, and
  answers the question with a reply

#### Scenario: An approve with decisions in its overall comment

- **WHEN** the owner approves with an overall comment that decides two open questions and no thread
- **THEN** the agent acts on both decisions (changing the code, the story or the spec as they ask) and publishes the
  next version with a note that says so, instead of waiting for the merge

### Requirement: orchestrate points to changebook

The `orchestrate` skill SHALL carry a short note that, with the changebook plugin installed, a subagent whose work is
ready for review publishes a changebook and returns its URL, and that feedback rounds are worked through with it.

#### Scenario: An orchestrated change

- **WHEN** the orchestrator relays a subagent's finished work
- **THEN** it hands the owner the changebook URL instead of a summary in chat
