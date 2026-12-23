---
name: changebook
description: The change view as a bound engineering notebook; the story leads, the patch is its evidence.
colors:
  ground: '#ededed'
  paper: '#ffffff'
  inset: '#f2f2ef'
  wash: '#f6f6f3'
  quiet: '#e4e4e1'
  hairline: '#e2e2de'
  seam: '#ededea'
  crease: '#dadad6'
  edge: '#d6d6d3'
  mist: '#6b6b6b'
  graphite: '#4a4a4a'
  charcoal: '#2a2a2a'
  ink: '#161616'
  person: '#d8d3c8'
  scrim: 'rgb(22 22 22 / 0.32)'
  pencil: '#5b3fa6'
  pencil-text: '#4a3290'
  pencil-tint: '#ece8f7'
  pencil-grid: 'rgb(91 63 166 / 0.075)'
  mark: '#faefc2'
  mark-line: '#fdf6da'
  mark-edge: '#dcc46a'
  add: '#eaf3ec'
  add-num: '#d6eadb'
  add-text: '#24553e'
  del: '#faecea'
  del-num: '#f2d6d1'
  del-text: '#8e2e24'
  hunk: '#f1f3f7'
  st-draft-bg: '#e8e8e5'
  st-draft: '#4a4a4a'
  st-review-bg: '#dce3ef'
  st-review: '#2c4e8c'
  st-changes-bg: '#f1e5cf'
  st-changes: '#7a4c0f'
  st-approved-bg: '#dde7e0'
  st-approved: '#24553e'
  st-merged-bg: '#e8e1ee'
  st-merged: '#6a3f78'
  syn-kw: '#a03a62'
  syn-str: '#276856'
  syn-com: '#7d7c75'
  syn-type: '#85540f'
  syn-num: '#2c4e8c'
  syn-fn: '#24497a'
typography:
  display:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '24px'
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: '-0.018em'
  headline:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '20px'
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: '-0.012em'
  title:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '16px'
    fontWeight: 600
    letterSpacing: '-0.01em'
  lede:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '17px'
    fontWeight: 400
    lineHeight: 1.62
  body:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.68
  ui:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '14px'
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "'Geist Variable', ui-sans-serif, system-ui, sans-serif"
    fontSize: '12.5px'
    fontWeight: 500
  code:
    fontFamily: "'Geist Mono Variable', ui-monospace, 'SFMono-Regular', Menlo, monospace"
    fontSize: '12.5px'
    fontWeight: 400
    lineHeight: '20px'
  address:
    fontFamily: "'Geist Mono Variable', ui-monospace, 'SFMono-Regular', Menlo, monospace"
    fontSize: '13px'
    fontWeight: 500
rounded:
  key: '4px'
  sm: '6px'
  control: '8px'
  md: '10px'
  lg: '14px'
  pill: '999px'
spacing:
  xs: '4px'
  sm: '8px'
  md: '12px'
  lg: '16px'
  xl: '20px'
  gutter: '32px'
  sheet: '48px'
components:
  button:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.ink}'
    rounded: '{rounded.control}'
    padding: '0 12px'
    height: '34px'
  button-hover:
    backgroundColor: '{colors.wash}'
  button-primary:
    backgroundColor: '{colors.ink}'
    textColor: '{colors.paper}'
    rounded: '{rounded.control}'
    padding: '0 12px'
    height: '34px'
  button-primary-hover:
    backgroundColor: '{colors.charcoal}'
  button-pencil:
    backgroundColor: '{colors.pencil}'
    textColor: '{colors.paper}'
    rounded: '{rounded.control}'
    padding: '0 12px'
    height: '34px'
  button-pencil-hover:
    backgroundColor: '{colors.pencil-text}'
  button-ghost-hover:
    backgroundColor: '{colors.quiet}'
  status-review:
    backgroundColor: '{colors.st-review-bg}'
    textColor: '{colors.st-review}'
    rounded: '{rounded.pill}'
    padding: '0 9px 0 8px'
    height: '24px'
  status-changes:
    backgroundColor: '{colors.st-changes-bg}'
    textColor: '{colors.st-changes}'
    rounded: '{rounded.pill}'
    padding: '0 9px 0 8px'
    height: '24px'
  phase-chip:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.graphite}'
    rounded: '{rounded.pill}'
    padding: '0 9px 0 8px'
    height: '24px'
  ref:
    backgroundColor: '{colors.inset}'
    textColor: '{colors.ink}'
    rounded: '{rounded.sm}'
    padding: '0 7px 0 5px'
  ref-open:
    backgroundColor: '{colors.mark}'
    textColor: '{colors.ink}'
  sheet:
    backgroundColor: '{colors.paper}'
    rounded: '{rounded.lg}'
    padding: '0 48px 48px'
  thread:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.charcoal}'
    rounded: '{rounded.md}'
  tab:
    textColor: '{colors.graphite}'
    typography: '{typography.ui}'
    height: '48px'
    padding: '0 12px'
  tab-current:
    textColor: '{colors.ink}'
---

# Design System: changebook

Approved by the owner; binding for `apps/web`. The approved example page is `look-and-feel/index.html` (open it in a
browser; screenshots in `look-and-feel/shots/`), the reference the web is built after. `.impeccable/` holds the
impeccable skill's sidecar of this file (`design.json`) and the example's direction contract (`surfaces/`).
How the web behaves is in `openspec/changes/add-web` (later `openspec/specs/web-*`).

## Overview

**Creative North Star: "The Bound Engineering Notebook"**

The change view reads like a bound notebook of one change: white sheets laid on origami's grey ground, numbered entries down a narrow rail, a story written at a fixed reading measure, and the evidence (patch, spec, design decisions) opened in a pane beside it. Ink does almost all the work. Colour is rationed to what it says: a status, a diff line, the open reference's target, a reviewer's comment.

The system borrows origami's look by reference (Geist and Geist Mono, grey ground with white sheets, origami's token names, lucide icons, the status chip colours) and adds two marks of its own. The reviewer's **copying pencil** (a deep violet) appears only where the owner is commenting: comment mode, pins, drafts, the comment cursor, the open-thread count. The **highlighter** (a pale yellow) marks what the open reference points at. Comment mode is the signature: every sheet is ruled as quad graph paper in faint pencil, the cursor becomes a pencil speech mark, and the innermost target under it is outlined and labelled.

Density is a reviewer's desk, not a dashboard: 14px interface type, 16px story type at 64ch, compact 34px controls, hairline borders, almost no shadow. Light theme only for now; every colour is a named token so a dark theme can redefine the same names.

**Key Characteristics:**

- Grey ground, white sheets with a near-invisible lift; the dark ink app bar is the notebook's spine.
- One own colour (pencil violet), used only for commenting; one marker (highlighter yellow), used only for the referenced target and text selection.
- Story column fixed at 64ch; extra width goes to the context pane, never the line.
- References are inset chips: a lucide kind icon, a mono address, a muted line range.
- Comment mode rules the sheets as 16px quad paper in pencil.

## Colors

A warm-grey neutral scale carries everything; three quiet semantic families (status, diff, syntax) and two signal colours (pencil, highlighter) sit on top.

### Primary

- **Copying Pencil** (pencil): the reviewer's indelible pencil. The pressed Comment button, the comment-mode banner, pins, the target outline and label, the composer's send button, the open-thread dot. Pencil Text is its readable form for counts and labels on light ground; Pencil Tint backs a picked passage and a quoted target; Pencil Grid rules the sheets in comment mode.

### Secondary

- **Highlighter** (mark): the open reference's chip and target lines, the active diagram node, a lit scenario, and `::selection`. Mark Line is the lighter wash across a referenced line range; Mark Edge draws the range's top and bottom rules and the gutter bar.

### Neutral

- **Ground** (ground): the page behind the sheets and the header.
- **Paper** (paper): sheets, menus, threads, the composer, default buttons.
- **Inset / Wash / Quiet**: recessed fills (inline code, ref chips, icon wells), the faintest hover and folded-thread fill, and ghost-button hover on the ground.
- **Hairline / Seam / Crease / Edge**: borders by weight. Seam divides inside a sheet; Hairline outlines a nested card; Crease is the tab rule and stronger hover border; Edge outlines controls and kbd keys.
- **Mist / Graphite / Charcoal / Ink**: text from quietest (metadata, counts) to strongest (titles, the primary button, the app bar).
- **Person** (person): a human avatar's fill; agents get Ink.

### Semantic families

- **Status** (st-\*): word plus colour, always both. Draft grey, in review blue, changes requested amber, approved green, merged violet. The merged violet is a status colour and stays distinct from the pencil.
- **Diff** (add, add-num, add-text, del, del-num, del-text, hunk): pale row fills, a stronger gutter fill, a dark readable text colour per side.
- **Syntax** (syn-\*): six muted hues, comments italic.

### Named Rules

**The Pencil Is The Reviewer Rule.** Pencil violet appears only on things the owner writes or is about to write: comment mode, pins, drafts, the comment cursor, open-thread counts. Never on navigation, status or emphasis.

**The One Highlighter Rule.** Only the target of the currently open reference is highlighted. Its neighbours stay unmarked; the highlight moves, it never accumulates.

**The Colour Says Something Rule.** Outside status, diff, syntax, reference target and comments, the interface is ink on paper on ground.

## Typography

**Body Font:** Geist (Geist Variable, self-hosted, with ui-sans-serif, system-ui)
**Mono Font:** Geist Mono (Geist Mono Variable, with ui-monospace, SFMono-Regular, Menlo), ligatures off

**Character:** One neutral grotesk for everything a person reads, one mono for everything that is an address: paths, line ranges, version numbers, step numbers, keys, code.

### Hierarchy

- **Display** (600, 24px, 1.25, -0.018em; 20px on phones): the change title, once per page.
- **Headline** (600, 20px, 1.3, -0.012em): a step heading in the story, beside its mono step number.
- **Title** (600, 16px): a requirement or decision heading in the pane; the sign-off heading at 15px.
- **Lede** (400, 17px, 1.62): the story's opening summary.
- **Body** (400, 16px, 1.68, max 64ch; 15.5px on phones): the story text.
- **UI** (400, 14px, 1.5): interface default; tabs at 500, buttons at 13.5px 500, threads at 13.5px.
- **Label** (500, 12.5px): facts line, metadata, captions, status chips (550).
- **Code** (Geist Mono 12.5px / 20px): diff rows and code; addresses in ref chips and pane titles at 13px 500; step numbers and versions at 13px 600.

### Named Rules

**The Address Is Mono Rule.** Anything that locates something (a path, a line range, a version, a step number, a key) is set in Geist Mono; prose never is.

**The Fixed Measure Rule.** The story stays at 64ch. Wider screens widen the pane and the margins, never the line.

## Layout

Three columns on a laptop: a 52px step rail, the story sheet (up to 660px), and the context pane taking the rest (roughly 45% at 1440px), with 20px gaps and 32px outer gutters. The rail and pane are sticky; the story scrolls. A rail longer than the window scrolls on its own and keeps the step in view in sight. The header sits on the ground above them and scrolls away: title line with status chip, facts line, actions to the right (version picker, Compare, Approve, More).

Under the header, the **sticky bar** (48px, translucent ground with a backdrop blur, a crease rule below) holds the tabs and, at the right, the Comment toggle with the drafts in the feedback as a dashed pencil count. It sticks to the top of the window, so the tabs and Comment are always in reach; once the header has scrolled out, the change's title (one line, truncated) and its status chip slide in at its left, set off by a crease hairline, after a home icon that leads to the list of changes (the wordmark is out of reach then). It is the same row before and after it sticks: nothing jumps, and its tabs and toggle are the only ones (one focus stop each; the title in it is for the eye, the header's title stays the page heading). Its height is one custom property, `--bar-h`; everything else that sticks (the rail, the pane, the guide line, a file's header, the file tree) sits below it, and every place a reference, a pin or a key scrolls to keeps it clear (`scroll-margin-top` and scrolling code add `--bar-h`). A pane that scrolls on its own sets it to 0 inside.

Spacing works in steps of 4 (4, 8, 12, 16, 20, 32, 48); the comment-mode ruling is a 16px square. The story sheet pads 48px at the sides; steps open with 40px above.

- **Below 1280px**: two columns (rail and story up to 680px); the pane floats fixed over the story's right side, at most 560px wide.
- **Below 760px**: one column. The rail hides; the story sheet goes edge to edge with square corners and 16px padding; the pane becomes a bottom sheet (68vh, 16px top corners, a grab handle, a scrim); Compare and More hide; the sticky bar is one 44px row (plus the top safe area) of the tabs, scrolling sideways and fading at the right, and Comment as an icon with its count, no title (the home icon does come once the header is out); the comment banner stretches across the bottom. What sits at the bottom (the composer, a thread, a dialog, the bottom sheet) moves above the on-screen keyboard, and the place commented on scrolls into view above it. In comment mode a finger scrolls the page and only a tap picks a target; there is no hover outline. Text fields are 16px for touch, so iPhones do not zoom into them.

Switching versions or opening the pane never reflows the story column.

**What is new since your review.** When an earlier version was reviewed, a note under the summary says how many steps changed since then and links to the comparison; new and changed steps carry a small neutral tag after their heading ("New", "Changed", "Code changed"), and the numbers of the others are dimmed to 45% in the rail and at the heading. Their text never is: a reader may find something they missed the first time.

## Elevation & Depth

Flat, with tonal layering. Sheets lift off the ground by a 1px ring and an almost invisible shadow; everything else is borders. Real shadow is reserved for things that float over content.

### Shadow Vocabulary

- **Sheet** (`box-shadow: 0 1px 1px rgb(22 22 22 / 0.03), 0 0 0 1px rgb(22 22 22 / 0.035)`): the white sheets on the ground.
- **Pop** (`box-shadow: 0 1px 2px rgb(22 22 22 / 0.06), 0 8px 24px rgb(22 22 22 / 0.10)`): menus, floating threads, the composer, the comment banner and feedback bar, the floating pane.
- **Bottom sheet** (`box-shadow: 0 -8px 30px rgb(22 22 22 / 0.16)`): the pane on phones.

### Named Rules

**The Float Earns The Shadow Rule.** Only surfaces that hover over the story (menus, composer, floating threads, bars, the floating pane) carry the pop shadow. Docked things use a border.

## Shapes

Soft, small corners that scale with size: 4px on kbd keys and focus rings, 6px on ref chips and small tools, 8px on controls and menu items, 10px on cards inside a sheet (threads, figures, menus, code blocks), 14px on sheets, full pills on status chips, badges and the comment banner. The pin is the one silhouette of its own: a 22px rounded square with one sharp corner (11px 11px 11px 3px), a speech mark pointing at its anchor. Borders are 1px throughout; drafts use a 1.5px dashed pencil border.

## Components

### Buttons

Quiet, compact, labelled with an icon and a word.

- **Shape:** 34px high, 8px corners, 12px side padding, 13.5px 500 text, optional trailing kbd key.
- **Default:** paper with an Edge border; hover Wash with a Crease border; active Inset.
- **Primary:** Ink fill, paper text, hover Charcoal. One per view (Approve).
- **Pencil:** pencil fill, used for adding a comment and for the pressed Comment toggle.
- **Ghost / Icon:** transparent, hover Quiet; icon-only buttons are 34px square.
- **Focus:** a 2px Ink outline, 2px offset.

### Status Chips

- **Style:** 24px pill, the status's tint fill and dark text, a 7px dot in currentColor before the word. The word is always present.
- **Phase chip:** what is reviewed, beside the status chip: "Plan" with a lucide drafting compass while a change's latest version is a plan (in the list, only then), "Change" with the diff icon in the change header once it is built. The same 24px pill without a colour of its own: Paper fill, a 1px Edge ring, Graphite text, the icon at 14px. The phase never gets a status colour; the status chip beside it says how the review stands.
- **A plan's words:** on a plan, approved reads "Plan approved" and changes requested "Plan · changes requested", in the status's own colours; the Approve button reads "Approve plan" ("Plan approved" once approved), and the version picker tags plan versions "Plan" (Graphite) or "Plan approved" (approved green).

### Reference Chips (signature)

- **Style:** an inline inset chip on Inset with a Hairline border, 6px corners: lucide kind icon (14px, Graphite), mono path at 13px, mono line range in Mist.
- **Hover:** lifts to paper with a Crease border.
- **Open:** highlighter fill with a Mark Edge border; its target in the pane is highlighted to match.

### Sheets

- **Corner Style:** 14px. **Background:** paper. **Shadow:** Sheet. **Padding:** 48px sides on the story.
- A sticky guide line (44px, translucent paper, Seam rule) right under the sticky bar names the step in view and carries up/down step navigation.

### Context Pane and Diff

- A sheet with a head (icon well, mono title, Mist subtitle, tools), a "Referenced by" list on Wash, then the diff.
- Diff rows are 12.5px/20px mono with a 40px line-number gutter. Added and removed rows take the diff fills; the referenced range takes the highlighter with Mark Edge rules above and below and a 3px gutter bar.
- **Unchanged files:** a file the story refers to that the change does not touch opens whole like a touched file's whole view, but with no row in a diff fill; the facts line says "Unchanged" (Graphite, semibold) and "shown because the story refers to it" (Mist), the subtitle "Lines 4–8 · unchanged". It has no "Open in" tool: the pane is its one place.
- **File tree:** under the touched files, after a Seam rule, a Mist label "Referenced, unchanged" heads the unchanged files the story refers to, each with a plain lucide file icon in Mist and no counts; choosing one opens it in the pane.
- **File tree width:** beside the diffs the tree is 272px wide; its right edge (a handle in the gap, as the pane's left edge) drags it wider, up to what leaves the diffs 480px, so long file names show in full. Arrow keys nudge it, a double click takes it back to 272px, and the width is remembered in `localStorage`. Where the tree stacks above the diffs there is no handle.

### Figures

- **Frame:** diagrams sit in a paper card with a Hairline border and 10px corners (a caption row under a Seam rule when boxes link); bundle images keep their own 1px Hairline frame.
- **View large:** a 30px icon-only button (lucide maximize, 16px) in the figure's top right corner, 8px in: translucent paper, an Edge border, Graphite; hover Wash with a Crease border and Ink. Shown on hover and focus where there is a pointer, always on touch screens. A real button named after its figure ("View large: Diagram · Then the command line…"); it is the app's own part, never a comment target, and sits clear of node links and pins.
- **Viewer:** the figure full screen on paper above everything (the CDK overlay, over the sticky header): a 52px head under a Seam rule with the figure's name, then zoom out, the zoom level in mono (it fits again), zoom in and close, all ghost buttons; a quiet pill at the bottom names the gestures. The figure opens fitted (an image at most at its natural size, a diagram at most twice its size), and zooms by the wheel, a trackpad or touch pinch and the buttons; a drag moves it; keys `+` `−` `0`, the arrows, Esc. Focus is trapped in it and goes back to the button. Diagrams stay vector (the page's sanitized SVG drawn larger, never rendered again); their linked nodes stay links, and following one closes the viewer and opens the reference as on the page. Where the figure is a place to comment on, the head has the Comment button (`c`) too: comment mode is the page's own, with its graph paper, outline and label, pins, composer, threads and banner in the viewer. A click or tap on a box or message then comments, also on a linked one; a drag still moves and a pinch still zooms, and pins keep their size at their place. A place that takes the focus by keyboard comes into view. Esc leaves the composer, the thread, comment mode, then the viewer. Text cannot be quoted there.
- **On phones:** a diagram keeps a width of at least 560px, a sequence diagram also at least three quarters of its own size, so that a message can be hit with a finger; it scrolls sideways inside its card.

### Threads and Pins

- **Pin:** pencil fill, white number; resolved pins go paper with an Edge ring and a check; draft pins go paper with a dashed pencil border.
- **Where a pin sits:** in the side margin at the top of its block. A table row's pin sits there at the height of its row; on phones, and in the pane, on the row's right end, half in the margin. A part of a diagram has it on its top right corner, where it stays when the diagram scrolls sideways. A participant drawn at the top and the bottom has one pin, at the top.
- **Thread:** paper card, 10px corners, pop shadow when floating, a 1px shadow when docked in the diff; a pencil-tint badge for its state.
- **Folded thread:** a Wash strip in the story showing an earlier remark and its answer; the remark's state is struck through in pencil, never erased.

### Tabs

- As tall as the sticky bar (48px; 44px on phones), 14px 500 Graphite with a lucide icon; the current tab is Ink with a 2px Ink underline on the bar's crease rule. Counts in Mist; the feedback count in Pencil Text.

### App Bar

- The notebook's spine: 48px of Ink across the top, the one dark surface. At the left the wordmark (home) and the breadcrumb; at the right, quiet in the bar's muted text, the version of the changebook in Geist Mono ("v0.5.1"), Keys with its `?`, and the session's avatar with logging out.
- The version opens the **changelog**: a dialog with the running version named under its title and the changelog of this build below it, newest release first, in a body that scrolls between Seam rules. The version and Keys are left out on phones.

### Comment Mode (signature)

- Sheets show a 16px quad ruling in Pencil Grid, fading in over 260ms.
- The cursor is a pencil speech mark with a plus; the innermost target under it gets a 2px pencil outline and a pencil label naming it.
- **Table rows** are outlined inside the row with square corners, as diff lines are; the picked row takes Pencil Tint from edge to edge. The header row stands for the whole table.
- **Parts of diagrams:** a box (node, participant, entity) gets a pencil halo along its shape. A message gets a 2px pencil rectangle around its words and its arrow, a note along its edge, since a halo is too weak around thin letters; picked, the rectangle fills with Pencil Tint. The focus of the keyboard looks the same as the pointer's.
- A pencil pill banner at the bottom centre names the mode, the Esc key, the draft count, "Review and send" and "Done".
- The composer is a 380px paper card with the quoted target on Pencil Tint and a pencil focus ring.

## Do's and Don'ts

### Do:

- **Do** keep every colour a named token so the dark theme can redefine the same names.
- **Do** pair every status colour with its word.
- **Do** set paths, line ranges, versions, step numbers and keys in Geist Mono.
- **Do** keep the story at 64ch and give extra width to the pane.
- **Do** use lucide icons at 16px with a 1.75 stroke (14px inside chips and metadata).
- **Do** ease state changes with `cubic-bezier(0.16, 1, 0.3, 1)` and drop all motion under `prefers-reduced-motion`.

### Don't:

- **Don't** use pencil violet for anything that is not a comment, a draft, or comment mode.
- **Don't** highlight more than the open reference's target.
- **Don't** put a shadow on anything docked in a sheet; shadows are for what floats.
- **Don't** widen the story line on wide screens.
- **Don't** let switching versions or panes reflow the story column.
