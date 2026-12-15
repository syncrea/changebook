## ADDED Requirements

### Requirement: One grammar for references

A reference SHALL be one of `patch:<path>[#L<n>[-L<m>] | #old-L<n>[-L<m>] | #hunk-<n>]`,
`code:<path>[#[old-]L<n>[-L<m>]]`, `spec:<capability>[#<requirement>[/<scenario>]]`,
`openspec:(proposal|design|tasks)[#<anchor>]`, `walk:<step>[/<block>[/<node>]]` or `asset:<path>`. Paths SHALL be
percent-decoded before they are looked up. A line range SHALL have its first line not after its last. The same
grammar SHALL be used in Markdown link destinations, image sources, Mermaid `click` lines and comment anchors.

#### Scenario: Parsing a range

- **WHEN** `patch:src/a%20b.ts#L10-L24` is parsed
- **THEN** the result is the kind `patch`, the path `src/a b.ts`, the new side and the lines 10 to 24

#### Scenario: A reversed range

- **WHEN** `code:src/a.ts#L24-L10` is parsed
- **THEN** the result is the error `bad-reference` with the reason "first line after last"

#### Scenario: Not a reference

- **WHEN** a link destination is `https://example.org/x`
- **THEN** it is an external link and not a reference

### Requirement: Each reference resolves to one target

A `patch:` reference with lines SHALL resolve only if every named line lies inside a hunk of that file on that side;
a `code:` reference SHALL resolve if the lines exist in the file's after-content (or before-content with `old-`); a
`spec:` reference SHALL resolve to a delta spec, a requirement by its slug, or a scenario by its slug within the
requirement; an `openspec:` reference SHALL resolve to a document, a heading slug, a design's short anchor `d<n>`, or
a task number; a `walk:` reference SHALL resolve to a step, a block, or a node with that id in that diagram block;
an `asset:` reference SHALL resolve to a file under `assets/`. A reference that does not resolve SHALL say why.

#### Scenario: Lines outside the diff

- **WHEN** the walkthrough links `patch:src/guard.ts#L80-L90` and the file's hunks cover new lines 1–40 only
- **THEN** the reference does not resolve, with the reason "lines 80–90 are not in the diff; use code:src/guard.ts#L80-L90"

#### Scenario: A design decision by its short anchor

- **WHEN** the design has the heading `### D3 Our own tar` and the walkthrough links `openspec:design#d3`
- **THEN** the reference resolves to that heading's section

#### Scenario: A diagram node

- **WHEN** step `publish` has a diagram as block 2 with node `api` and a reference is `walk:publish/2/api`
- **THEN** it resolves to that node, labelled with the node's text

### Requirement: Slugs are derived one way

A slug SHALL be the text with `ß` replaced by `ss`, normalized with NFKD, without combining marks, lowercased, with every run of characters
outside `a-z0-9` replaced by one `-`, trimmed of `-`, and `section` if empty. A repeated slug in one document SHALL
get `-2`, `-3` in order. A design heading that starts with `D<number>` SHALL also answer to `d<number>`. The step
slug `intro` SHALL be reserved for the text before the first step.

#### Scenario: Umlauts and punctuation

- **WHEN** a requirement is titled `Requirement: Größe & Grenzen prüfen`
- **THEN** its slug is `grosse-grenzen-prufen`

#### Scenario: Two equal headings

- **WHEN** a walkthrough has two steps `## Tests`
- **THEN** their slugs are `tests` and `tests-2`

### Requirement: Mermaid diagrams link nodes with click lines

In a diagram, `click <id> "<ref>" ["tooltip"]` and `click <id> href "<ref>" ["tooltip"]` SHALL link the node `<id>` to
the reference. A `click` line that names a callback SHALL be an error. A `click` line SHALL be checked like any
reference, and its node id SHALL appear in the diagram's source as a node. A `click` in a diagram type other than
flowchart, class or state diagram SHALL be a warning.

#### Scenario: A linked node

- **WHEN** a flowchart holds `api[POST /api/bundles] ` and `click api href "spec:api-bundles#publish-a-version"`
- **THEN** the index lists that reference as made at `walk:<step>/<block>/api`

#### Scenario: A callback

- **WHEN** a diagram holds `click api call alert(1)`
- **THEN** the checks report the error `diagram-callback`

### Requirement: The index knows targets, references and back-links

Indexing a bundle SHALL answer every target with its reference, a label for people and its text; every reference
made with its place and its resolution; and for every target the places that refer to it, including references to a
line range that contains the target's lines.

#### Scenario: Back-links of a diff line

- **WHEN** step `guard` links `patch:src/guard.ts#L10-L24` and a diagram node links `patch:src/guard.ts#L12`
- **THEN** the back-links of new line 12 of `src/guard.ts` are the block in step `guard` and the diagram node

### Requirement: Only safe links

A link in the walkthrough or an OpenSpec document SHALL be a reference, or an external link with the scheme
`https`, `http` or `mailto`. Any other destination, including relative paths, `javascript:`, `data:` and `file:`,
SHALL be an error of the checks. An image SHALL be an `asset:` reference.

#### Scenario: A script link

- **WHEN** the walkthrough holds `[x](javascript:alert(1))`
- **THEN** the checks report the error `unsafe-link`

#### Scenario: An image from the internet

- **WHEN** the walkthrough holds `![x](https://example.org/x.png)`
- **THEN** the checks report the error `external-image`
