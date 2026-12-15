## ADDED Requirements

### Requirement: A check answers findings

Checking a bundle SHALL answer a list of findings, each with a severity (`error` or `warning`), a stable code, a
message for people, and where it is (a file of the bundle and a line, when there is one). A bundle with an error
SHALL NOT be packable or publishable; warnings SHALL NOT block. The same function SHALL be used by the CLI and the
server.

#### Scenario: A broken reference

- **WHEN** line 14 of `walkthrough.md` links `spec:auth#log-in` and no such requirement exists
- **THEN** the findings hold an error `unresolved-reference` at `walkthrough.md:14` with the reason and the closest
  existing requirement slugs

#### Scenario: Only warnings

- **WHEN** the only finding is a warning
- **THEN** the bundle counts as passing

### Requirement: What is checked

The checks SHALL cover: the layout and `bundle.json` schema; the file list against the patch; the patch against the
files; the walkthrough's title and steps; every reference in the walkthrough and in the OpenSpec documents; Mermaid
`click` lines; flowchart node ids that Mermaid (the version the web pins) reads as keywords and refuses to parse,
such as `graph` or `end`; links and images; limits; the presence of `openspec/` when `bundle.json` names an OpenSpec
change and the reverse; and assets' types by their first bytes.

#### Scenario: A Mermaid keyword as a node id

- **WHEN** a flowchart in step `sign-in` has the line `cmds --> graph[Microsoft Graph]`
- **THEN** the checks report the error `mermaid-reserved-id` at that line, naming the node `graph`, the diagram and
  the step, and suggesting another id
- **AND** a node `graphql` or `endpoint` is not reported

#### Scenario: An OpenSpec change named but missing

- **WHEN** `bundle.json` has `"openspec": "add-x"` and the bundle has no `openspec/` folder
- **THEN** the checks report the error `openspec-missing`

#### Scenario: An asset that is not an image

- **WHEN** `assets/shot.png` starts with `<svg`
- **THEN** the checks report the error `asset-type`

### Requirement: Warnings that help the story

The checks SHALL warn about: touched text files the walkthrough never refers to (with the count and the paths), a
step without any reference or diagram, a step over 400 words, a walkthrough without any diagram, raw HTML in
Markdown, a file left out as too large, Mermaid `click` lines in diagram types that cannot link, and Mermaid
`%%{ … }%%` directives (the web drops them).

#### Scenario: Files not mentioned

- **WHEN** the patch touches 12 text files and the walkthrough and its diagrams refer to 9 of them
- **THEN** the findings hold one warning `unreferenced-files` naming the 3 others

#### Scenario: A walkthrough without diagrams

- **WHEN** no step holds a Mermaid diagram
- **THEN** the findings hold the warning `no-diagram`

### Requirement: Findings are machine-readable

Findings SHALL have a zod schema in the format library so the CLI can print them as JSON and the API can answer
them in a refusal.

#### Scenario: Findings as JSON

- **WHEN** a finding is serialized and parsed again with its schema
- **THEN** the result equals the original
