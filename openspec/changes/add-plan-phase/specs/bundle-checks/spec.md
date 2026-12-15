## ADDED Requirements

### Requirement: Context files are checked

The checks SHALL report as errors a file under `files/context/` whose path the patch touches (`context-touched`) and
more context files than the limit (`too-many-files`), and SHALL warn about a context file that no `code:` reference
names (`unused-context`). Context files SHALL count towards the bundle's size and entry limits, and each SHALL be
within the limit of one file under `files/`.

#### Scenario: A file nobody refers to

- **WHEN** the bundle holds `files/context/src/old.ts` and no `code:` reference names `src/old.ts`
- **THEN** the checks report the warning `unused-context` for that file

### Requirement: Mermaid syntax is checked with an injected parser

The format SHALL offer a check of every Mermaid diagram of the walkthrough that removes its `click` lines, hands the
rest to a parser the caller provides, and reports a parse failure as the error `mermaid-syntax` at the walkthrough
line the failure names, with the parser's first line of explanation. The format SHALL NOT depend on Mermaid itself.

#### Scenario: A dangling arrow

- **WHEN** a flowchart in step `publish` holds `a[x] -->` with nothing after the arrow, and the parser answers a parse
  error on line 2 of the diagram
- **THEN** the check reports the error `mermaid-syntax` at the walkthrough line of that diagram line

#### Scenario: A valid diagram with links

- **WHEN** a flowchart holds nodes and `click` lines with references
- **THEN** the parser receives the diagram without its `click` lines and the check reports nothing

### Requirement: A plan is checked as a plan

When `bundle.json` says `phase: plan`, the checks SHALL warn (`plan-touches-code`) when the patch touches files other
than plan documents (files under `openspec/`, and Markdown, text, reStructuredText or AsciiDoc documents anywhere),
naming them. For every bundle, a walkthrough reference to the bundle's OpenSpec change (`openspec:` or `spec:`) SHALL
count as mentioning the touched files under `openspec/changes/<change>/` for the `unreferenced-files` warning.

#### Scenario: A plan with code in it

- **WHEN** a plan's patch touches `openspec/changes/add-name/design.md` and `src/greet.ts`
- **THEN** the checks warn `plan-touches-code` naming `src/greet.ts`

#### Scenario: A plan without OpenSpec

- **WHEN** a project plans without OpenSpec and a plan's patch touches only `docs/plans/greet-by-name.md`
- **THEN** the checks do not warn `plan-touches-code`

#### Scenario: A plan whose story links its design

- **WHEN** a plan's patch touches only the documents of `openspec/changes/add-name/` and the walkthrough links
  `openspec:design#d1`
- **THEN** the checks report no `unreferenced-files` warning
