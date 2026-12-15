# Tasks

Needs `add-bundle-format` merged; builds against the API contract (`@changebook/format/contract`) with a small mock of
the API (from the example bundles) until `add-api` is merged, then against the real backend. Group 1 first, then 2–5 in
parallel by area, 6 after 3 and 4, 7 last.

## 1. The app

- [x] 1.1 `apps/web` with `@angular/build:application` (browser only, `outputMode: static`), Tailwind 4, the tokens of
      `docs/design/DESIGN.md` (D14) in `styles.css`, Geist fonts, lucide; the dev server passes `/api` on to `127.0.0.1:3000`
      (`proxy.conf.json`); vitest through the Angular unit-test builder as in origami.
- [x] 1.2 `data/`: `request.ts` (fetch with `X-Changebook: 1`, the contract's schemas, 401 → login), signal stores
      (`@ngrx/signals`) for session, bundles, version (with index), threads, reviews; `events.ts` (`EventSource`, reconnect, refetch).
- [x] 1.3 `shared/`: button, chip, dialog and popover (CDK overlay), toast, keyboard shortcuts service (D12),
      `render-markdown.ts` (D8, the one place with `bypassSecurityTrustHtml`, lint rule elsewhere).
- [x] 1.4 A mock API for development and specs that serves the example bundles and their threads.

## 2. Shell (web-shell)

- [x] 2.1 Login page, auth guard, logout with the drafts question.
- [x] 2.2 List page with filters in the URL and live updates.
- [x] 2.3 Deleting a change (D13): the menu item, the confirmation dialog, the `bundle-deleted` handling.
- [x] 2.4 Specs: the `web-shell` scenarios.

## 3. Change view (web-change-view)

- [x] 3.1 Layout of D3 as in the approved example: black app bar, header, tabs, compact numbered step rail with
      tooltips, context pane ("Referenced by" at the top; resizable at 1280 px and wider, floating below, a bottom sheet
      with scrim on phones, closed there on first load), URL state (D2).
- [x] 3.2 Walkthrough (D4): blocks with targets, reference links with kind icons, hover previews, the sticky step line,
      `j`/`k`.
- [x] 3.3 Mermaid (D5): lazy chunk, strict config, directive removal, SVG sanitizing, node finding per diagram type,
      node links and targets, render errors. Spec: renders the example's diagrams and finds every node.
- [x] 3.4 Diff and whole-file views (D6): file tree, unified and split, line links and ranges, expanding context,
      back-link bars, long lines wrapped with a hanging indent, `highlight.js` lazily.
- [x] 3.5 Spec tab (D7).
- [ ] 3.6 Specs: the `web-change-view` scenarios, including the two script scenarios against the real rendering
      pipeline.

## 4. Comments (web-comments; D9)

- [x] 4.1 Comment mode service: on/off, graph-paper sheets, pencil cursor (`public/comment-cursor.svg`), bottom
      banner, link capture, target discovery, innermost-target hover with label, tabindex while on.
- [x] 4.2 Picking: click, diff range by drag and Shift-click, text selection to a `TextQuote` (format's anchors), the
      floating Comment button, keyboard picking.
- [x] 4.3 Composer popover, drafts on the server, "Send now".
- [x] 4.4 Pins (blocks, cards, gutter, diagram nodes as overlays), quote highlights, thread popover with actions,
      threads docked under their line in the pane's diff, `n`/`p`, "Show resolved".
- [x] 4.5 Feedback bar and send dialog; Approve in the header.
- [x] 4.6 Feedback tab: every thread grouped by place, placements, the Outdated group.
- [x] 4.7 Specs: the `web-comments` scenarios.

## 5. Versions (web-versions; D10)

- [x] 5.1 Version picker and the older-version notice; the new-version toast.
- [ ] 5.2 Compare page: notes and answered threads, files (diff component), walkthrough word diffs, spec changes.
      Built but for the files' diff view: `compare-files.component.ts` keeps a slot for `shared/diff`'s view.
- [x] 5.3 Specs: the `web-versions` scenarios.

## 6. Polish

- [ ] 6.1 A design pass with the owner on the example bundles (look, spacing, the comment cursor, the pins), against
      the approved example `docs/design/look-and-feel/index.html`.
- [ ] 6.2 Keyboard and screen-reader pass: every action by keyboard, labels on icon buttons, focus visible.
- [x] 6.3 A gap of the approved example (its design review): about a dozen hard-coded colours (app bar text and keys,
      the +/− ratio bar, story text, gutter numbers, the hunk header, placeholders, the composer quote border, the
      feedback count ring) become tokens in `styles.css`; no hex values in components (the dark theme later, D14).
- [x] 6.4 A gap of the approved example: status chips beyond its in-review and changes-requested: draft, approved,
      merged and closed (grey outline), from the `st-*` tokens.
- [x] 6.5 A gap of the approved example: a visible hover state on the "Referenced by" rows (its hover is Wash on
      Wash).
- [x] 6.6 Figures viewed large: a "View large" button on every diagram and bundle image, a full-screen viewer with
      zoom and pan (DESIGN.md "Figures").

## 7. Wrap-up

- [ ] 7.1 Build, test, typecheck, lint green; `npx nx serve web` against `npx nx serve api` with the example bundles.
