## ADDED Requirements

### Requirement: init starts a bundle from the repository

`changebook init [<id>] [--base <ref>] [--openspec <change>]` in a git repository SHALL create `.changebook/<id>/`
with a `bundle.json` filled from git (id, version 1, title, repo, base as the merge base with the default branch
unless given, head, author, status `in-review`) and a walkthrough skeleton, SHALL add `.changebook/` to
`.git/info/exclude`, and SHALL then add the patch and, if named, the OpenSpec change. It SHALL refuse an existing
bundle folder of that id.

#### Scenario: A branch with an OpenSpec change

- **WHEN** an agent runs `changebook init --openspec add-name` on a branch with two commits after `main`
- **THEN** `.changebook/add-name/` holds `bundle.json` with `id: add-name`, `base` the merge base, `head` HEAD,
  `openspec: add-name`, the patch, the files, `openspec/`, and a walkthrough with the proposal's title

#### Scenario: Outside a repository

- **WHEN** `init` runs in a folder that is not in a git repository
- **THEN** it exits with code 2 and says so

### Requirement: add-patch writes the patch, the files and the file list

`changebook add-patch [--base <ref>] [--head <ref>]` SHALL write `changes.patch` with the format's git command,
`files/before/` and `files/after/` from git for every touched text file within the size limit, the `files` list of
`bundle.json`, and the resolved `base` and `head`; SHALL remove files of an earlier run that no longer belong; and
SHALL warn when touched files have uncommitted changes.

#### Scenario: New commits after the first run

- **WHEN** a commit removes a file's last change and `add-patch` runs again
- **THEN** that file is gone from the patch, from `files/` and from the list, and the checks pass

#### Scenario: A binary file

- **WHEN** the change modifies `docs/logo.png`
- **THEN** the list marks it binary and `omitted: binary`, and no copy of it is under `files/`

### Requirement: add-openspec copies the change

`changebook add-openspec <change>` SHALL copy the proposal, design, tasks and delta specs of
`openspec/changes/<change>/` (or of its newest archived copy) into the bundle's `openspec/`, replacing an earlier
copy, and SHALL set `openspec` in `bundle.json`.

#### Scenario: An archived change

- **WHEN** the change was archived as `openspec/changes/archive/2026-12-01-add-name/`
- **THEN** its files are copied and `openspec` is `add-name`

### Requirement: refs lists the targets an agent can link

`changebook refs [<kind>] [--file <path>] [--json]` SHALL print every target of the bundle's index with its reference
and label, and for diffs every hunk and every run of added lines as a ready range.

#### Scenario: Copying a range

- **WHEN** an agent runs `changebook refs patch --file src/greet.ts`
- **THEN** the output holds `patch:src/greet.ts#L4-L7` (the run of added lines; line 8 is context) with the first added
  line of that run

### Requirement: check reports findings with places

`changebook check [--json]` SHALL run the format's checks on the bundle folder, print each finding with its file,
line, severity, code and message, end with a summary line, and exit 1 if there is any error.

#### Scenario: A typo in a reference

- **WHEN** the walkthrough links `spec:greeting#greet-by-nam`
- **THEN** `check` prints `walkthrough.md:<line> error unresolved-reference` naming `greet-by-name` as the closest
  match and exits 1

### Requirement: pack writes the archive

`changebook pack [--out <file>]` SHALL refuse a bundle with errors, and SHALL otherwise write the format's
deterministic archive, leaving out `.state.json`.

#### Scenario: Packing

- **WHEN** a valid bundle `add-name` version 1 is packed
- **THEN** `add-name-v1.tar.gz` is written and reading it back gives the same files without `.state.json`
