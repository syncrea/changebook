## MODIFIED Requirements

### Requirement: Each reference resolves to one target

A `patch:` reference with lines SHALL resolve only if every named line lies inside a hunk of that file on that side;
a `code:` reference SHALL resolve if the lines exist in the file's after-content (or before-content with `old-`) for a
touched file, or in its copy under `files/context/` (on either side) for a file the patch does not touch; a `spec:`
reference SHALL resolve to a delta spec, a requirement by its slug, or a scenario by its slug within the requirement;
an `openspec:` reference SHALL resolve to a document, a heading slug, a design's short anchor `d<n>`, or a task
number; a `walk:` reference SHALL resolve to a step, a block, or a node with that id in that diagram block; an
`asset:` reference SHALL resolve to a file under `assets/`. A reference that does not resolve SHALL say why.

#### Scenario: Lines outside the diff

- **WHEN** the walkthrough links `patch:src/guard.ts#L80-L90` and the file's hunks cover new lines 1–40 only
- **THEN** the reference does not resolve, with the reason "lines 80–90 are not in the diff; use code:src/guard.ts#L80-L90"

#### Scenario: A design decision by its short anchor

- **WHEN** the design has the heading `### D3 Our own tar` and the walkthrough links `openspec:design#d3`
- **THEN** the reference resolves to that heading's section

#### Scenario: A diagram node

- **WHEN** step `publish` has a diagram as block 2 with node `api` and a reference is `walk:publish/2/api`
- **THEN** it resolves to that node, labelled with the node's text

#### Scenario: Unchanged code a plan points at

- **WHEN** the patch does not touch `src/greet.ts`, the bundle holds `files/context/src/greet.ts` with 8 lines, and
  the walkthrough links `code:src/greet.ts#L4-L8`
- **THEN** the reference resolves to those lines, labelled as lines of an unchanged file

#### Scenario: A file that is neither touched nor bundled

- **WHEN** the walkthrough links `code:src/other.ts#L1` and the bundle has no touched or context file of that path
- **THEN** the reference does not resolve, with the reason that the file is neither touched nor bundled for context
