## ADDED Requirements

### Requirement: Switching versions

The change view SHALL offer every version with its time, publisher, the first line of its note and whether it was
approved, and SHALL show any version; an older version SHALL carry a notice with links to the latest version and to
what changed since.

#### Scenario: An older version

- **WHEN** the owner opens version 1 of a change with three versions
- **THEN** the view shows version 1 with a notice "v3 is the latest" and links to v3 and to the comparison of 1 and 3

### Requirement: What changed between versions

The comparison of two versions SHALL show the notes of the versions in between and the threads they answered, the files
changed between them as diffs of their after-contents, a notice when the base changed, the walkthrough's changed steps
with changed blocks as word diffs, and the changed parts of the OpenSpec change; unchanged parts SHALL be folded.

#### Scenario: After a round of feedback

- **WHEN** the owner compares version 2 with version 3 that answered two threads
- **THEN** the page shows version 3's note, both threads with the agent's replies, the changed lines of the touched file
  and the changed walkthrough paragraph with its words marked

### Requirement: A new version is announced, not forced

When a new version of the change on screen is published, the view SHALL offer it with links to it and to what changed,
and SHALL NOT switch by itself.

#### Scenario: While reading

- **WHEN** an agent publishes version 4 while the owner reads version 3
- **THEN** a notice offers "v4 · What changed · Go to v4" and the page stays on version 3
