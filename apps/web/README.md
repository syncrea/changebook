# apps/web

The changebook web (OpenSpec change `add-web`): Angular, browser only, against the API of `apps/api`. Its design is
`docs/design/DESIGN.md` and the approved example `docs/design/look-and-feel/index.html`; its rules are
`docs/guidelines/angular.md`.

```bash
npx nx serve web            # against `npx nx serve api` on 127.0.0.1:3000 (proxy.conf.json)
npx nx serve web -c mock    # against the mock API in the browser; passphrase `changebook`
npx nx test web             # specs (Vitest through the Angular unit-test builder)
node apps/web/scripts/make-mock-bundles.mjs   # rewrites the mock's example bundles after examples/ changed
```

## Styling: Tailwind utilities from the tokens

Every token of DESIGN.md is in `@theme` in `src/styles.css`: colours, fonts, text sizes, radii, shadows, the spacing
DESIGN.md names (`gutter`, `sheet`, `rail`, `story`, `floating-pane`), breakpoints (`wide:` = 1280 px and wider,
`max-wide:`, `max-phone:` = narrower than 760 px), motion. Components style with the utilities made from them
(`bg-sheet`, `bg-paper`, `text-ink`, `text-mist`, `border-hairline`, `bg-pencil-tint`, `rounded-card`, `shadow-pop`,
`text-ui`, `font-strong`, `animate-rise`…).

- No hand-written component CSS, no raw colours (`#…`, `rgb(…)`), no bracket values for something a token names.
  A colour, size or shadow the design needs and the theme lacks goes into `@theme` first, with its DESIGN.md name.
- Custom CSS only where a utility cannot express it (the graph-paper sheet in comment mode, the pencil cursor, the
  highlighter band, diff gutters), in `styles.css`'s `@layer components`, built on the same tokens
  (`var(--color-…)`, `var(--spacing-…)`). `.sheet` is the white paper surface every tab shows its content on; in
  comment mode (`[data-commenting]` on the change page) its graph paper and the pencil cursor appear by themselves.
- Icons: `<app-icon name="…" />` with names from `shared/icons.ts` (lucide); add an icon there, never inline SVG.

## Who owns what

The shell (this builder) made the frame, the data layer and the extension points below. Each next builder fills the
files named for them and keeps to the contracts; a change to a contract is agreed with the shell's owner.

### Extension points

| Point               | Where                                           | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tabs                | `features/change/change.routes.ts` (`tabs`)     | Each tab is a routed child of the change page, chosen by `?tab=`. A tab component is a container: it may inject the change's stores and services. Replace the placeholder's body, keep its selector and class name.                                                                                                                                                                                                                                                              |
| Opening references  | `data/reference.service.ts`                     | `ReferenceService`: `open(ref, event)` (pane; Ctrl/Cmd opens the tab), `close()` (Back when the pane pushed the entry), `openInTab(ref)` (`?tab=` + `?at=`), `showTab`, `copy`; signals `ref`, `tab`, `at`, `thread`, `step` (the Changes tab's step filter). Every reference chip, line link and back-link goes through it.                                                                                                                                                     |
| What the pane shows | `shared/pane/pane-content.ts`                   | `PANE_CONTENT` maps a reference kind to a lazily loaded component with the inputs `PaneContentInputs` and outputs `PaneContentOutputs`. The pane's frame (head, "Referenced by", resize, sheet on phones) is the shell's; only the body is yours. Replace the component in its file, not the map.                                                                                                                                                                                |
| Step rail           | `shared/rail-slot.ts`                           | `RailSlot.attach(portal)` puts content into the 52 px column left of the story (walkthrough tab only, hidden on phones); `detach(portal)` when the tab goes. Use a `TemplatePortal` of your own markup.                                                                                                                                                                                                                                                                          |
| Keys                | `shared/shortcuts.ts`                           | `ShortcutRegistry.register(shortcuts, destroyRef?)`: a key, a label for the `?` list, a group, a priority; `run` returning `false` passes the key on. Esc priorities (D12): composer 40, popover 30, pane 20 (shell), comment mode 10 (shell). Keys are ignored in text fields.                                                                                                                                                                                                  |
| Comment mode        | `data/comment-mode.store.ts`                    | `CommentModeStore` (`on`, `toggle`, `set`), per change page. The header button, `c` and Esc already use it; the page sets `data-commenting`.                                                                                                                                                                                                                                                                                                                                     |
| Change data         | `data/change.store.ts`, `data/version.store.ts` | `ChangeStore`: detail (versions, reviews, status), `latest`, `deleted`, `announced`; `VersionStore`: `bundle`, `index` (the skeleton `VersionIndex` of `@changebook/format`: file summaries, no diff lines or contents), `meta`. Both refetch on the event stream and after a reconnect. `FilePartsStore` (`data/file-parts.store.ts`): `load(path)` fetches one file's diff and contents once per version; `files()` is what views read (`parts` for `readTarget`, `fileLoad`). |
| Threads             | `data/threads.store.ts`                         | `ThreadsStore`: `threads` (all states, drafts included), `open`, `drafts`, `byTarget`, `load`; refetches on `thread-changed`/`review-submitted`. The writing methods (create, reply, resolve, drafts, send) are the comment builder's to add here.                                                                                                                                                                                                                               |
| Requests and events | `data/request.ts`, `data/events.ts`             | `ApiClient.get/send/act` → `Result` with `RequestFailure`; the CSRF header and 401 → login are built in. `ApiEvents.on(types, destroyRef?)` (an `undefined` means "reconnected, refetch").                                                                                                                                                                                                                                                                                       |
| Parts               | `shared/`                                       | `appButton`, `appField`, `appMenu`/`appMenuItem` (CDK menu), `appKey`, `app-status-chip`, `app-avatar`, `app-icon`, `openDialog` + `app-dialog-frame` + `app-confirm-dialog`, `Toasts.show(text, actions?)`, `shortTime`/`relativeTime`.                                                                                                                                                                                                                                         |
| Mock API            | `data/mock/`                                    | `provideMockApi(options)` in specs (`TestBed.inject(MOCK_SERVER)` to `emit` events, `reconnect`, `publishAgain(id)`, change `changes`); `-c mock` in the browser, `window.changebookMock` in the console. Serves `hello-name` v1 and v2 (example bundles) with threads, 2 plans, and five more, one per status. Extend `mock-data.ts` and the routes in `mock-api.ts` as the contract grows.                                                                                     |

### Files per builder

- **Walkthrough**: `features/walkthrough/*` (the tab: steps, blocks, Mermaid, the sticky step line, `j`/`k`, the rail
  through `RailSlot`), `shared/walk/walk-pane.component.ts` (`walk:`, `asset:`, `bundle:` in the pane),
  `shared/render-markdown.ts` (new; the one place that trusts HTML, lint-enforced).
- **Code and diff**: `features/code/*` (the Changes tab), `shared/diff/*` (`diff-pane` for `patch:`, `code-pane` for
  `code:`, and the diff view the compare page reuses).
- **Spec view**: `features/spec/*` (the Spec tab), `shared/spec/spec-pane.component.ts` (`spec:` and `openspec:`).
- **Comment mode**: `features/feedback/*` (the Feedback tab), the writing side of `ThreadsStore`, pins, composer,
  thread popovers, the feedback bar and review dialog (new files under `features/feedback/` or `shared/comments/`),
  and the header's Approve, which today approves at once (`ChangePageComponent.approve`) and may become a dialog.
- **Compare page**: `features/compare/*` (`/c/:id/compare/:a/:b`; the placeholder has the app bar and inputs).

The shell keeps: `app.*`, `data/` apart from the writing side of threads, `features/login`, `features/changes`,
`features/change` (frame, header, version picker, older-version notice, new-version toast, pane frame, delete dialog),
`shared/` apart from the folders named above, and `styles.css` (add tokens there, see above).

## Comment targets and docking

Comment mode (`shared/comments/`, the layer `app-comment-layer` on the change page) knows nothing of the views. It
works from these attributes alone; every part that can be commented on keeps to them.

| Attribute                | On                                                                           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `data-cb-target="<ref>"` | a place                                                                      | Its canonical reference (`formatReference` of `@changebook/format`): `walk:<step>/<n>`, `patch:<path>#L22`, `#old-L5`, `spec:…`; a table row `…~r3`, a list item `…~2.1`, a message or note of a sequence diagram `…~m4`, `…~n1`. A diff line is one target per line (per side in split view); ranges come from dragging, Shift-click or Shift+arrows. The innermost target under the pointer wins; one ref may appear several times on the page (story and pane), each copy gets its pin. |
| `data-cb-twin`           | a second element of a target                                                 | The target's second handle (the lower box of a participant): a click picks the target as on the first element, but it has no pin and no Tab stop, and going to the reference finds the first one.                                                                                                                                                                                                                                                                                          |
| `data-cb-label="…"`      | a target (optional)                                                          | The name the hover label and the composer show (`Line 22 · a.ts`); without it `targetLabel` makes one from the ref.                                                                                                                                                                                                                                                                                                                                                                        |
| `data-cb-pin`            | inside a target (optional)                                                   | Where the pin goes. An empty element: the layer puts its pin in it. A `<button>`: the target draws its own pin (the diff's fold button for docked threads, in the layer's tones from `shared/comments/pin-tone.ts`: dashed for drafts, a check for resolved threads, which with "Show resolved" dock folded); the layer adds none and treats it as the place's pin for `n`/`p` and `?thread=`. Clicks on it never start a comment.                                                         |
| `data-cb-dock="<ref>"`   | a row after a line                                                           | A docking slot for the threads that end on that line (`dockLinesOf(threads, path, showResolved)` says which lines). Empty: the layer renders the cards into it. Filled by its owner (the diff's `THREAD_DOCK`, which the change page sets to `DockedThreadsComponent`): left alone. Never a comment target.                                                                                                                                                                                |
| `data-cb-composer`       | an empty slot in a container (with `data-cb-composer-area` on the container) | Where the composer docks for a target inside that container instead of floating by it. The context pane has one at its foot, so a comment on a line in the pane's diff is written in the pane.                                                                                                                                                                                                                                                                                             |
| `data-cb-ui`             | the layer's own parts                                                        | Not a target, clicks pass. Put it on controls inside a story that must keep working in comment mode (the walkthrough's verdict row).                                                                                                                                                                                                                                                                                                                                                       |

A figure viewed large (`shared/figure/`, the attribute `data-cb-figure`) is the one overlay whose targets count: its copy of
a diagram keeps the marks, so a place is there twice while it is open. The layer gives the viewer comment mode through
`FigureComments`.

In comment mode a plain click on a link or chip inside a target comments on the target; Alt-click follows it. A range
pins and docks on its last line. Comment bodies render through `renderMarkdown`; their chips open in the pane.
