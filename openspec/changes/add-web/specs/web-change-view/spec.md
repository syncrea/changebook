## ADDED Requirements

### Requirement: The walkthrough reads step by step

The Walkthrough tab SHALL show the title, the summary and the change's facts, then the steps in order with a compact
step rail of step numbers that marks the step in view and names each step in a tooltip, and a sticky step line that
names the step in view; it SHALL move to the next or previous step with `j` and `k`, with the step line's buttons and
with a "Next" link at the end of each step.

#### Scenario: Moving through the story

- **WHEN** the owner presses `j` twice from the top of the example
- **THEN** the view is at step 2 "Then the command line passes it on", the rail marks "2" and the step line names the
  step

#### Scenario: A step's name in the rail

- **WHEN** the owner hovers or focuses the rail's entry "3"
- **THEN** a tooltip shows the name of step 3

### Requirement: References open beside the story

A reference in the walkthrough, in an OpenSpec document, in a comment or on a diagram node SHALL open its target in a
context pane beside the content (or over it on narrow screens), with the places that refer to the target
("Referenced by") at the top of the pane and the target below them, scrolled to and highlighted, with "Copy reference"
and "Open in its tab"; Ctrl or Cmd with a click SHALL open the target in its tab instead. Hovering a
reference SHALL show a short preview of the target.

#### Scenario: From a sentence to the lines

- **WHEN** the owner clicks "`main`" linked to `patch:src/greet.ts#L4-L8`
- **THEN** the pane shows "Referenced by" with the places that link these lines, then the diff of `src/greet.ts` with
  new lines 4–8 highlighted and in view, and the story stays where it was

#### Scenario: From a requirement link to the spec

- **WHEN** the owner clicks a link to `spec:greeting#greet-by-name`
- **THEN** the pane shows that requirement with its scenarios

### Requirement: Diagram nodes are links

A Mermaid diagram SHALL render with each node named in a `click` line acting as a link to its reference (by mouse and
keyboard), and a node SHALL be highlighted while its target is open in the pane.

#### Scenario: Clicking a box

- **WHEN** the owner clicks the node "main reads --name" in the example's diagram
- **THEN** the pane opens at `patch:src/greet.ts#L4-L8` and the node shows as active

#### Scenario: A diagram that does not render

- **WHEN** a diagram's source has a syntax error
- **THEN** its place shows the error and the source, and the rest of the walkthrough renders

### Requirement: Figures can be viewed large

Every diagram and bundle image SHALL have a "View large" button, no comment target, that opens it full screen and
fitted, to zoom (buttons, wheel, pinch, `+` `−`, `0` to fit) and move (drag, arrows); Esc SHALL close it and give
focus back to the button. A diagram SHALL show the page's sanitized SVG, its linked nodes still links that close the
viewer and open the reference as on the page. On a figure that is a comment target the viewer SHALL offer comment mode,
shared with the page: the figure and the parts of a diagram SHALL take comments by click, tap and keyboard and show
their pins, while a drag or pinch still moves and zooms; Esc SHALL leave the composer, a thread, comment mode, then the
viewer.

#### Scenario: A diagram large

- **WHEN** the owner presses "View large" on the diagram of step 2 and then the node "main reads --name"
- **THEN** the diagram fills the screen, then the viewer closes and the pane opens at `patch:src/greet.ts#L4-L8`

#### Scenario: A comment on a diagram large

- **WHEN** the owner views the diagram of step 2 large, presses `c`, clicks the node "main reads --name" and adds a comment
- **THEN** the viewer stays open with a dashed pin on the node, and the page's diagram has the same pin

#### Scenario: An image large

- **WHEN** the owner presses "View large" on an `asset:` image of the walkthrough, zooms in and presses Esc
- **THEN** the image showed at its natural size or fitted, larger after the zoom, and focus is back on the button

### Requirement: Code knows where the story mentions it

Diff lines, whole-file lines, requirements, design sections and diagram nodes that are referenced SHALL show it (a
gutter bar or a chip) and list the places that refer to them; choosing a place SHALL go back to it in the walkthrough
and make it stand out briefly.

#### Scenario: From a line back to the story

- **WHEN** the owner hovers the gutter bar of new line 5 of `src/greet.ts` and picks "node 'main'"
- **THEN** the Walkthrough shows the diagram of step 2 with the node pulsing

### Requirement: Diffs and whole files

The Changes tab SHALL show a file tree with change kinds, counts and open-thread marks, and each file's diff unified or
split, with old and new line numbers that are links to their reference, hidden context that can be expanded from the
bundle's files, syntax colours, and a whole-file view of the after (or before) content. Large files SHALL start
collapsed. Long lines SHALL wrap with a hanging indent instead of scrolling sideways.

#### Scenario: Copying a line reference

- **WHEN** the owner clicks new line number 12 and Shift-clicks 14
- **THEN** "Copy reference" copies `patch:src/guard.ts#L12-L14`

#### Scenario: A long line

- **WHEN** a diff line is wider than the diff
- **THEN** it wraps, and its continuation starts indented past the line's own indentation

#### Scenario: Expanding context

- **WHEN** the owner expands the 30 hidden lines between two hunks
- **THEN** those lines show from the bundle's file with their numbers

### Requirement: The change view from phone to wide screen

The change view SHALL follow the approved example (`docs/design/`): a black app bar; at 1280 px and wider the step
rail, the story and the context pane side by side; below 1280 px the pane floating over the story; below 760 px one
column without the rail, with the pane as a bottom sheet over a scrim, closed on first load unless the URL names a
reference. Opening the pane or switching versions SHALL NOT reflow the story column.

#### Scenario: A phone opens a change

- **WHEN** the owner opens `/c/hello-name` on a 390 px wide screen
- **THEN** the story shows in one column and the pane is closed

#### Scenario: A reference on a phone

- **WHEN** the owner taps a reference on a 390 px wide screen
- **THEN** the pane opens as a bottom sheet over a scrim, and a tap on the scrim closes it

#### Scenario: A narrower laptop

- **WHEN** the owner opens a reference at 1200 px wide
- **THEN** the pane floats over the story's right side and the story column keeps its width

### Requirement: The tabs and Comment stay in reach

The change view SHALL keep a slim bar with the tabs and the Comment toggle, with the count of draft comments in the
feedback, at the top of the window while the page scrolls; once the header has scrolled out it SHALL also show the
change's title and status on screens 760 px and wider. Below 760 px the bar SHALL be one row of at most 44 px plus the
top safe area, without the title. Other sticky parts and every place scrolled to (a step, a reference, a pin) SHALL
stay below the bar.

#### Scenario: Scrolling down the walkthrough

- **WHEN** the owner scrolls down the walkthrough at 1440 px wide
- **THEN** the bar with the title, the tabs and Comment stays at the top, and the step line sticks right below it

#### Scenario: A reference on a phone

- **WHEN** the owner opens `patch:src/greet.ts#L4-L8` in the Changes tab on a 390 px wide screen
- **THEN** the bar shows the tabs and Comment in one row and the highlighted lines are in view below it and the
  file's header

### Requirement: The OpenSpec change is readable and linkable

When the bundle holds an OpenSpec change, the Spec tab SHALL show the proposal, design, tasks and each delta spec, with
requirements as cards with their operation and scenarios, heading anchors that copy their reference, and the back-links
of each requirement and section.

#### Scenario: A design decision

- **WHEN** the owner opens `openspec:design#d1`
- **THEN** the design's section "D1 A missing value falls back" is shown and its back-links name the walkthrough step
  that links it

### Requirement: Nothing in a bundle runs or loads from elsewhere

Rendered Markdown SHALL NOT contain raw HTML, script, event attributes or links other than references, `https`, `http`
and `mailto`; images SHALL load only from the bundle; Mermaid SHALL render in strict mode without its own links,
directives or HTML labels, and its output SHALL be sanitized.

#### Scenario: Script in a walkthrough

- **WHEN** a walkthrough holds `<img src=x onerror=alert(1)>` and `[x](javascript:alert(1))`
- **THEN** the first shows as text, the second as plain text without a link, and no script runs

#### Scenario: A Mermaid label with HTML

- **WHEN** a node's label is `<b onclick=alert(1)>x</b>`
- **THEN** the label shows as text and no handler exists in the page
