## ADDED Requirements

### Requirement: Threads follow a step whose heading was reworded

Placing an anchor on a walkthrough step, block or diagram node SHALL first find the step: the step of the same slug;
else the step of the later version whose heading has the highest word similarity to the old heading, if at least 0.6;
else the step that holds the most blocks with the old step's block texts. A node SHALL follow its id in that step.

#### Scenario: A step heading turned from future to present

- **WHEN** version 1 has the step "The CLI will collect context files" with a commented paragraph, and version 2 has
  the step "The CLI collects context files" with that paragraph unchanged
- **THEN** the anchor is `moved` to that paragraph of the new step, not `outdated`

### Requirement: Threads follow a block rewritten in place

In the step found, a block SHALL be placed `same` or `moved` at a block with equal text, else `changed` at the most
similar block of the same kind if the word similarity is at least 0.6, else `changed` at the same block number if it
resolves, else `moved` to a block with equal text in any step, else `outdated`.

#### Scenario: A paragraph inserted above

- **WHEN** version 2 inserts a paragraph at the start of a step and rewords the commented block 1 from future to past
  tense
- **THEN** the anchor is `changed` at block 2, not at the new block 1

### Requirement: Lines of an unchanged file follow it into the build

An anchor on lines of a context file SHALL be placed like lines of a touched file: in a later version that still holds
the file for context, by the snapshot's lines nearest to the old place; in a later version that touches the file, in
its after-content by the same rule; `changed` at the same lines if they exist but differ; `outdated` when the later
version has the file neither touched nor for context.

#### Scenario: The plan's code gets built

- **WHEN** a v1 plan thread sits on `code:src/greet.ts#L1` of a context file, and v2 touches `src/greet.ts` and inserts
  two lines above that line without changing it
- **THEN** the thread is `moved` to `code:src/greet.ts#L3` in v2
