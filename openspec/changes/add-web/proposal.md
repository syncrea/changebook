# Proposal: the web

## Why

The owner should understand a change the way it was built: read the story step by step, see the diagram, click a
box and land on the code that does it, click a requirement and see the spec it fulfils, and from any line of code
see where the story talks about it. And when something is off, point at it (a box, a line, a sentence) and say so,
without writing an issue. The web is where that happens.

## What Changes

- **`apps/web`**: Angular 22 (standalone components, signals, OnPush, inline templates, Tailwind 4), served as static
  files by the API. **No server-side rendering** (D1).
- **Login** with the passphrase only; the web's comments are signed "Owner" (fixed for now).
- **The list of changes**: open ones first, filters by status and repo, search, live updates.
- **The change view**: a header (title, status, versions, actions) and four tabs: **Walkthrough** (the story, with a
  step rail and Mermaid diagrams whose nodes link), **Changes** (every file's diff with a file tree, unified or split,
  whole-file view), **Spec** (the OpenSpec change: proposal, design, tasks, delta specs with requirement anchors),
  **Feedback** (every thread and review). A **context pane** opens references beside the story, so the story stays
  in view while the code, spec or design part shows next to it.
- **References both ways**: every reference in text and diagrams is a link; every diff range, requirement, design
  section and diagram node shows "referenced in …" back-links; hover shows a preview; every target has a copyable
  reference.
- **Deleting a change** from its header menu, after a confirmation.
- **Versions**: switch versions, see what changed between two versions (notes, answered threads, files, steps, specs),
  and get told when a new version arrives.
- **Comment mode**: a button (or `c`) turns the cursor into a comment cursor; targets highlight under it; a click or a
  text selection opens a composer anchored there; comments collect as drafts and go out together as feedback with a
  verdict; threads show at their place in every later version (moved, changed or outdated).
- **The approved look** (`docs/design/DESIGN.md`, the example page `docs/design/look-and-feel/index.html`): laptop
  first, the phone supported the example's way (D3, D14).
- **Safe rendering**: Markdown without raw HTML, sanitized; Mermaid in strict mode without its own links; only
  references and `http(s)`/`mailto` links; images only from the bundle.

## Capabilities

### New Capabilities

- `web-shell`: login, the list of changes, live updates, the app's frame.
- `web-change-view`: the walkthrough, diagrams, diffs and code, specs, the context pane, references and back-links,
  safe rendering.
- `web-comments`: comment mode, targets and anchoring, the composer, threads, drafts and feedback, placement across
  versions, keyboard use.
- `web-versions`: switching versions and comparing them.

### Modified Capabilities

None.

## Impact

- New `apps/web`. Uses `@changebook/format` (index, references, anchors, contract types) in the browser.
- Dependencies (to approve), pinned to origami's versions where it has them: `@angular/*` 22 (common, compiler, core,
  forms, platform-browser, router, cdk), `@angular/build` (dev), `@ngrx/signals` (the guidelines' store), `rxjs`,
  `tslib`, `tailwindcss` and
  `@tailwindcss/postcss` (dev), `marked`, `dompurify`, `mermaid`, `lucide`, `@fontsource-variable/geist` and
  `-mono`; new: `highlight.js` (syntax colours in the diff, approved by the owner). Not: `@angular/ssr`,
  `@angular/platform-server`, `express`.
