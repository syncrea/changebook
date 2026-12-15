## ADDED Requirements

### Requirement: Comment mode

The change view SHALL offer a Comment button and the key `c` that turn comment mode on and off; `Esc` SHALL turn it
off when no composer is open. In comment mode the sheets SHALL be ruled as graph paper, the content area SHALL show the pencil comment cursor and a
banner, links SHALL NOT navigate on a plain click, and the innermost commentable element under the pointer SHALL be
outlined and labelled. Pencil violet SHALL be used only for comment mode, pins, drafts and comment counts.

#### Scenario: Entering

- **WHEN** the owner presses `c` on the Walkthrough tab
- **THEN** the sheets show the graph-paper ruling, the cursor over the content becomes the pencil comment cursor, the
  banner shows, and hovering a paragraph outlines it with its label

#### Scenario: A link in comment mode

- **WHEN** the owner clicks a reference link in comment mode
- **THEN** the composer opens for the paragraph holding the link, and the pane does not open

### Requirement: What can be commented

Walkthrough blocks, diagrams and their nodes, diff lines and ranges, file headers, whole-file lines, requirements,
scenarios, OpenSpec sections and tasks, and the change as a whole SHALL be commentable targets, each with the reference
of the format's anchors. A diff range SHALL lie in one file and on the side of its first line.

#### Scenario: A range of diff lines

- **WHEN** the owner drags from new line 12 to new line 14 of `src/guard.ts`
- **THEN** the composer opens for `patch:src/guard.ts#L12-L14`

#### Scenario: A diagram node

- **WHEN** the owner clicks the node "greet name" in comment mode
- **THEN** the composer opens for that node, labelled "Node 'greet name'"

### Requirement: Selected text becomes a quote

Selecting text inside one target SHALL open the composer with the selection as the quote, in comment mode on release
and outside it through a floating Comment button; a selection across two targets SHALL open nothing and say why.

#### Scenario: Quoting words

- **WHEN** the owner selects "falls back to `world`" in step 1's paragraph
- **THEN** the composer shows that quote and the comment's anchor holds it with the text around it

#### Scenario: Across two paragraphs

- **WHEN** a selection starts in one paragraph and ends in the next
- **THEN** no composer opens and a hint says to select within one part

### Requirement: The composer and drafts

The composer SHALL show what is commented, take Markdown, save with Ctrl/Cmd+Enter as a draft kept on the server, and
cancel with Esc (asking first when text was typed); it SHALL also offer sending a comment at once. Comment mode SHALL
stay on after a comment is added.

#### Scenario: A reload keeps drafts

- **WHEN** the owner adds two drafts and reloads the page
- **THEN** both drafts are still there with their pins

### Requirement: Pins and threads

Every target with threads SHALL carry a pin (dashed for drafts) that opens its thread; a quote SHALL be highlighted in
its target where the browser supports it. A thread SHALL show its author as person or agent, the body, the replies,
resolutions and reopenings in order, and actions to reply, resolve, reopen, and edit or delete own drafts. `n` and `p`
SHALL go to the next and previous open thread. Resolved threads SHALL hide their pins unless "Show resolved" is on.

#### Scenario: An agent's answer

- **WHEN** a thread was resolved by version 3 with a reply
- **THEN** the thread shows the agent's reply, "answered in v3" and a link to what changed

### Requirement: Threads dock beside their code

In the context pane's diff, an open thread SHALL show docked under its line inside the diff instead of in a popover,
and the line's pin SHALL show or hide it.

#### Scenario: A thread beside its code

- **WHEN** the pane shows a diff range that has an open thread on new line 22
- **THEN** the thread shows docked under line 22 inside the diff, and the line's pin hides or shows it

### Requirement: Sending feedback

While drafts exist, the view SHALL show how many and offer a dialog that lists them, takes an overall text and a verdict
(request changes, approve, comment only) and sends them as one review. Approving SHALL also be possible without
drafts.

#### Scenario: Requesting changes

- **WHEN** the owner sends three drafts with the verdict "Request changes" and a text
- **THEN** the drafts become one review, the status shows "changes requested", and the bar disappears

### Requirement: Threads follow the change into later versions

On a later version than the one a thread was made on, the thread SHALL show at its placed target with "moved from …"
or "changed since vN" (with the earlier text available), and an outdated thread SHALL show only in the Feedback list
with a link to its own version.

#### Scenario: An outdated comment

- **WHEN** a comment on a step removed in version 2 is viewed in version 2
- **THEN** it has no pin, appears under "Outdated" in the Feedback list, and "Show in v1" opens it at its place

### Requirement: Commenting works by keyboard

In comment mode Tab SHALL move through the targets, showing their outline and label, Enter SHALL open the composer for
the focused target, and in a diff the arrow keys SHALL move between lines and Shift with an arrow SHALL extend the range.

#### Scenario: Without a mouse

- **WHEN** the owner presses `c`, tabs to a requirement and presses Enter
- **THEN** the composer opens for that requirement
