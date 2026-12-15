## MODIFIED Requirements

### Requirement: init starts a bundle from the repository

`changebook init [<id>] [--base <ref>] [--openspec <change>] [--plan]` in a git repository SHALL create
`.changebook/<id>/` with a `bundle.json` filled from git (format 2, id, version 1, title, repo, base as the merge base
with the default branch unless given, head, author, status `in-review`, phase `plan` with `--plan`, else `build`) and a
walkthrough skeleton, SHALL add `.changebook/` to `.git/info/exclude`, and SHALL then add the patch and, if named, the
OpenSpec change. It SHALL refuse an existing bundle folder of that id.

#### Scenario: A branch with an OpenSpec change

- **WHEN** an agent runs `changebook init --openspec add-name` on a branch with two commits after `main`
- **THEN** `.changebook/add-name/` holds `bundle.json` with `id: add-name`, `base` the merge base, `head` HEAD,
  `openspec: add-name`, `phase: build`, the patch, the files, `openspec/`, and a walkthrough with the proposal's title

#### Scenario: Outside a repository

- **WHEN** `init` runs in a folder that is not in a git repository
- **THEN** it exits with code 2 and says so

#### Scenario: Starting a plan

- **WHEN** an agent runs `changebook init --plan --openspec add-name` after committing only the OpenSpec change
- **THEN** `bundle.json` has `phase: plan` and the patch holds the change's documents

## ADDED Requirements

### Requirement: phase sets what the next version is

`changebook phase <plan|build>` SHALL set `phase` in the bundle folder's `bundle.json` and print it; without an
argument it SHALL print the current phase. It SHALL NOT contact the server.

#### Scenario: From plan to build

- **WHEN** an agent runs `changebook phase build` in a folder pulled from a plan version
- **THEN** `bundle.json` has `phase: build` and the next publish is a build version

### Requirement: Files the story refers to are bundled for context

`check`, `publish`, `pack` and `add-patch` SHALL first bring `files/context/` in line with the `code:` references of the
walkthrough and the OpenSpec documents: copy from git at the bundle's head every referenced file the patch does not
touch, as text within the file size limit, and remove the copies no reference names or the patch now touches; and SHALL
print how many files are bundled for context. A referenced path that does not exist at head SHALL stay unresolved,
with a reason that says so.

#### Scenario: A plan links the code it will change

- **WHEN** the walkthrough links `code:src/guard.ts#L12-L30`, the patch does not touch `src/guard.ts`, and the agent
  runs `changebook check`
- **THEN** `files/context/src/guard.ts` holds the file at head and the reference resolves

#### Scenario: The build touches the file

- **WHEN** a later commit changes `src/guard.ts` and the agent runs `changebook add-patch`
- **THEN** `files/context/src/guard.ts` is gone and the file is under `files/before/` and `files/after/`

### Requirement: refs lists the lines of any file

`changebook refs code --file <path> [--match <text>]` SHALL list the file's lines at the bundle's head, touched or not,
each as a `code:` reference with its text, keeping only the lines that contain the text when `--match` is given.

#### Scenario: Finding a function in unchanged code

- **WHEN** an agent runs `changebook refs code --file src/guard.ts --match "export const guard"`
- **THEN** the output holds `code:src/guard.ts#L12` and the line's text

### Requirement: check validates Mermaid syntax

`changebook check`, `publish` and `pack` SHALL check every diagram with Mermaid's parser, of the version the web pins,
loaded from a second file next to the CLI only when one of these commands runs, and report `mermaid-syntax` errors with
their lines. Without that file they SHALL warn `mermaid-unchecked` and go on.

#### Scenario: A broken diagram

- **WHEN** the walkthrough has a flowchart with an unclosed bracket and the agent runs `changebook check`
- **THEN** it reports `mermaid-syntax` at the walkthrough line of the bracket and exits 1
