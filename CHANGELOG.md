## v0.9.0 — 2026-12-23

### New

- **Comment in full screen.** A diagram or image you view large has the Comment button too (or press `c`): point at a box, a message or the whole figure and write your comment there. Dragging still moves the figure and pinching still zooms it, the pins stay at their places, and the same comments are on the page when you close it. Esc closes one thing after the other: the comment, comment mode, then the full screen.

  After you save a comment, the keyboard stays at the place it is about. On a phone no frame stays around a part of a diagram after a tap. The name of a box whose label wraps no longer loses the space between its lines.

## v0.8.0 — 2026-12-22

### New

- **Comment on one row of a table.** In comment mode every row is a place of its own, in the walkthrough and in the OpenSpec documents. Your comment says which row it means, and stays with it when rows are added or moved.

  **Comment on the parts of a diagram.** In sequence diagrams you can point at a participant (its upper or its lower box), a message or a note; entities and the boxes of architecture, C4, requirement, kanban and block diagrams can be picked too. The agent reads "message 4 (login page → API: signature)" instead of "the diagram".

  **Links to rows and messages.** A link to a row, a list item, a message or a note opens its place with that part marked.

  On a phone nothing stays outlined any more after a tap. Comments on list items under a scenario's step sit on the right item.


### Improvements & fixes

- **Find your way in a long change.** The step list beside the walkthrough scrolls when it is longer than the window and keeps the step you are reading in sight. Once the top of the page is out of view, a home icon in the bar leads back to the list of changes.

  The repository filter of the list shows the repository it filters by, also when you come from a link.

## v0.7.0 — 2026-12-21

### New

- From the second round on, the walkthrough shows what is new since the version you reviewed last: new and changed steps are marked, the numbers of the others are dimmed, and a line at the top counts them and links to the comparison.

## v0.6.1 — 2026-12-21

### Improvements & fixes

- Commenting on a phone: the comment box, threads, dialogs and the reference pane stay above the on-screen keyboard, with the place you comment on in view; and in comment mode a swipe scrolls the page without selecting anything, only a tap selects.
- The skill asks agents for pictures of everything visual, in the project's own design tools: mockups in a plan before anything is built, real screenshots in a build. `changebook check` warns (`no-picture`) when interface files change and the walkthrough shows none.

## v0.6.0 — 2026-12-17

### New

- **What's new, in the app.** The app bar shows the version of the changebook you are using, beside Keys; a click on it
  opens the changelog, newest release first.

  **Long file names in full.** The Changes tab's file tree can be made wider: drag its edge beside the diffs, or focus it
  and use the arrow keys; a double click takes it back. The width is remembered.


### Improvements & fixes

- The comment composer's "Add to feedback" button and its menu arrow are one height again, and Cancel, "Review and send" and the pane's "Open in" are the compact size they were meant to be.
- The server names its real version in `GET /api/meta`, which the app bar now shows: it said 0.0.1 until now.

## v0.5.1 — 2026-12-16

### Improvements & fixes

- The Changes tab can show the files of one walkthrough step, or the changed files no step mentions ("Not in the story"); the choice is in the link (`?step=`).
- **`changebook comments --wait` waits for the next review after you have read one.** Reading the reviews with plain `changebook comments` (or `--json`) now counts as having seen them, so a wait afterwards no longer prints them again at once, for example in a bundle folder an agent pulled and worked through.

## v0.5.0 — 2026-12-16

### New

- **Large changes stay light.** A version keeps a short summary per file instead of repeating every diff and file, and
  the server, the web and the CLI read a file only when it is needed. The Changes tab opens the first 50 files, renders
  each one as it comes near the screen and loads a collapsed file when you open it, so a change of thousands of files
  with dozens of versions stays within the server's memory. Revealing a thread far down the Changes tab now lands on its
  line. Update the plugin together with the server: an older `changebook comments` cannot read the new index, and a
  newer one says when the server needs an update.

  **An easier local start.** `changebook serve` prints a one-time login link and takes keys (`l` a new link, `o` open
  the browser, `q` stop). `changebook token --name <agent>` gives an agent elsewhere its own revocable token instead of
  the passphrase. Under WSL, `changebook open` opens the Windows browser.

  **Memory.** On Node 24 the image's heap is now 384 MB in all, as intended; it was 576 MB in the 512 MB container.

## v0.4.0 — 2026-12-15

### New

- **changebook is open source.** Apache-2.0, on GitHub at `syncrea/changebook`, with the image on
  `ghcr.io/syncrea/changebook` (amd64 and arm64) and the CLI on npm as `@syncrea/changebook`.

  **One command runs it on your machine.** `changebook serve` starts the server and the web on `127.0.0.1:4380`, with
  its data in `~/.local/share/changebook` and a passphrase it makes itself; the CLI on the same machine finds it without
  any setting. `changebook open` opens the web already logged in, through a one-time code.

  **Works with more coding agents.** The plugin ships for Claude Code and in the Agent Plugins format (Codex, Copilot,
  VS Code, Cursor, Antigravity), the repository is its own marketplace, and `npx skills add syncrea/changebook --skill
  changebook` covers the others; the skill waits for a review in the best way each agent offers. `changebook
  self-update` updates the way the CLI was installed. `docs/agents.md` has the install lines.

  **Security updates.** zod 4.6.7 (memory exhaustion while validating oversized input) and DOMPurify 3.5.1.