## MODIFIED Requirements

### Requirement: One grammar for references

A reference SHALL be one of `patch:<path>[#L<n>[-L<m>] | #old-L<n>[-L<m>] | #hunk-<n>]`,
`code:<path>[#[old-]L<n>[-L<m>]]`, `spec:<capability>[#<requirement>[/<scenario>][~<item>]]`,
`openspec:(proposal|design|tasks)[#<anchor>][~<item>]`, `walk:<step>[/<block>[/<node> | ~<item>]]` or
`asset:<path>`, where `<item>` is a list item's path: its position from 1 among the target's top-level items, then
for a nested item its position in its parent, joined with `.`, at most six levels. Paths SHALL be percent-decoded
before they are looked up. A line range SHALL have its first line not after its last. The same grammar SHALL be used
in Markdown link destinations, image sources, Mermaid `click` lines and comment anchors.

#### Scenario: Parsing a range

- **WHEN** `patch:src/a%20b.ts#L10-L24` is parsed
- **THEN** the result is the kind `patch`, the path `src/a b.ts`, the new side and the lines 10 to 24

#### Scenario: A reversed range

- **WHEN** `code:src/a.ts#L24-L10` is parsed
- **THEN** the result is the error `bad-reference` with the reason "first line after last"

#### Scenario: Not a reference

- **WHEN** a link destination is `https://example.org/x`
- **THEN** it is an external link and not a reference

#### Scenario: A nested list item

- **WHEN** `openspec:design#open-questions~3.1` is parsed and formatted again
- **THEN** the result is the kind `openspec`, the document `design`, the anchor `open-questions`, the item path
  3, 1, and formatting gives the same string

#### Scenario: An item where none can be

- **WHEN** `walk:the-guard~2` or `patch:src/a.ts~1` is parsed
- **THEN** the result is the error `bad-reference`, saying that items follow a block, an OpenSpec document, section
  or task, a requirement or a scenario

## ADDED Requirements

### Requirement: Every list item is a target

The index SHALL hold a target of the kind `item` for every list item in the own body of a walkthrough block, an
OpenSpec document (its text before the first heading), section (up to the next heading of any depth), task (items
nested under it), requirement (its text before its first scenario) and scenario. Top-level items SHALL be counted in
document order through the whole body, by position (not by the number an ordered list displays); task lines of
`tasks.md` and the items of option lists SHALL NOT be items. An item's text SHALL be its reader's text with its
nested items and without option lists, and its label SHALL name the item and its parent.

#### Scenario: The third open question

- **WHEN** the design's section "Open Questions" holds a list of four items
- **THEN** `openspec:design#open-questions~3` resolves to the third, labelled "Item 3 of 'Open Questions'"

#### Scenario: Two lists in one section

- **WHEN** a proposal section holds a list of three items, a paragraph, then a list of two items
- **THEN** the first item of the second list is `~4`

#### Scenario: A scenario's steps

- **WHEN** a scenario has the lines `- **WHEN** …`, `- **THEN** …`, `- **AND** …`
- **THEN** `spec:<capability>#<requirement>/<scenario>~3` resolves to the AND line

#### Scenario: Too few items

- **WHEN** a reference names `walk:the-guard/2~7` and block 2 has five items
- **THEN** it does not resolve, with the reason "block 2 of step the-guard has 5 items"
