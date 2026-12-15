## MODIFIED Requirements

### Requirement: publish sends the next version

`changebook publish [--note <text>] [--draft]` SHALL set `version` to the server's latest version + 1 (1 for a new
id), require a version note from version 2 on, refuse a format the server does not read, check and pack the bundle,
upload it, and on success print the URL and the warnings, record the published version, and clear `addresses` and
`versionNote` for the next round. It SHALL refuse (exit 1, uploading nothing) when the server's latest version is newer
than the version the folder last published or pulled, or when the folder never published or pulled and the id exists
on the server, saying which version came first, who published it, and to `pull` it. On a version conflict during the
upload it SHALL say who is ahead and exit 1. When the folder's phase is `plan` and the server says a plan version was
approved, it SHALL print a hint to run `changebook phase build` before publishing the build.

#### Scenario: The first publish

- **WHEN** an agent publishes a new valid bundle
- **THEN** version 1 is created and the CLI prints its web URL

#### Scenario: A second version without a note

- **WHEN** the server has version 1 and `publish` runs without a note
- **THEN** the CLI exits 2 asking for `--note` and uploads nothing

#### Scenario: Answers go along

- **WHEN** `address c1 "Done: …"` ran before `publish` of version 2
- **THEN** version 2 carries the answer, thread `c1` is resolved in version 2, and `bundle.json` has no addresses left

#### Scenario: A folder behind the server

- **WHEN** a folder pulled at version 1 publishes after another agent published version 2
- **THEN** the CLI exits 1 naming version 2 and its publisher, suggests `changebook pull`, and uploads nothing

#### Scenario: A planned hand-over

- **WHEN** the planning agent published version 1, and the implementing agent ran `changebook pull <id>` in its own
  worktree, added its commits and runs `publish`
- **THEN** version 2 is published without a conflict
