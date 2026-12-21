# References

A reference is `scheme:target`. It works as a Markdown link destination (`[the guard](patch:src/guard.ts#L12-L30)`),
as an image source (`![the login page](asset:login.png)`) and in a Mermaid `click` line. `changebook check` resolves
every one of them; an unresolved reference is an error and names the closest match.

## Find them with `changebook refs`

Never count lines yourself. List the targets and copy the reference:

```bash
changebook refs                          # everything
changebook refs patch --file src/greet.ts   # one file's diff: the file, each hunk, each run of added lines
changebook refs patch --old --file src/a.ts # also the runs of deleted lines
changebook refs spec                     # capabilities, requirements, scenarios
changebook refs openspec                 # proposal and design headings, decisions (d1, d2, …), tasks
changebook refs walk                     # your own steps, blocks and diagram nodes
changebook refs code --file src/guard.ts # every line of a file at the bundle's head, touched or not
changebook refs code --file src/guard.ts --match "export const guard"   # only the lines with that text
changebook refs openspec --items         # list items (decisions marked) and table rows too: left out by default, there are many
changebook refs walk --items             # the same for your steps, with the messages and notes of sequence diagrams
changebook refs --json                   # the same as data
```

Each line is a reference and a label, for example (`changebook refs patch --old --file src/greet.ts`, then lines of
`refs spec` and `refs openspec`):

```
patch:src/greet.ts            Diff of src/greet.ts (modified, +6 −3)
patch:src/greet.ts#hunk-1     @@ -1,5 +1,8 @@ in src/greet.ts
patch:src/greet.ts#old-L1     deleted: export const greet = (): string => 'Hello, world';
patch:src/greet.ts#L1-L2      added: export const greet = (name?: string): string =>
patch:src/greet.ts#old-L3-L4  deleted: export const main = (): void => {
patch:src/greet.ts#L4-L7      added: export const main = (argv: readonly string[]): void => {
spec:greeting#greet-by-name   Requirement 'Greet by name'
openspec:design#d1            D1 A missing value falls back
```

With `--items`, every list item, row, message and note is listed after its parent, and an item you gave options marks
them, the recommended one with `(*)`:

```
openspec:design#open-questions~1  Item 1 of 'Open Questions': Should an empty name (--name "") fall back to the world too? · decision: Yes, fall back | No, greet the empty name
walk:the-guard-checks-it/2~2.2    Item 2.2 of block 2 of 'The guard checks it': Should it trim the value? · decision: Trim it | Keep it as given (*)
walk:what-the-server-refuses/2~r3  Row 3 'Counter went down' of block 2 of 'What the server refuses'
walk:the-browser-signs/1~m4        Message 4 'login page → API: signature' of block 1 of 'The browser signs'
```

`refs code` answers one line per line, `code:src/guard.ts#L12  export const guard = …`; it is how a plan finds the
lines of code it will change but does not touch yet.

A run covers only added (or, with `--old`, deleted) lines; widen it by hand when the sentence is about the context
line after it too (`#L4-L8` takes in the closing `};`). The runs of added lines are the ranges a walkthrough names
most often. Narrow a run to the lines you mean when it
is longer than what the sentence talks about.

## The schemes

| Reference                                     | Points to                                                                             |
| --------------------------------------------- | ------------------------------------------------------------------------------------- |
| `patch:src/a.ts`                              | the diff of that file (its new path; the old path also works for deleted and renamed) |
| `patch:src/a.ts#L10-L24`                      | new-side lines 10 to 24 in the diff; every line must lie inside a hunk                |
| `patch:src/a.ts#L12`                          | one new-side line                                                                     |
| `patch:src/a.ts#old-L5-L8`                    | old-side lines 5 to 8 in the diff (deleted or context lines)                          |
| `patch:src/a.ts#hunk-2`                       | the second hunk of that file                                                          |
| `code:src/a.ts#L10-L24`                       | lines of the whole file after the change, anywhere in the file (unchanged code too)   |
| `code:src/a.ts#old-L10`                       | a line of the whole file before the change                                            |
| `code:src/b.ts#L3-L5`                         | lines of a file the patch does not touch, as it is at head (bundled for context)      |
| `spec:auth`                                   | the delta spec of the capability `auth`                                               |
| `spec:auth#log-in-with-a-passkey`             | the requirement "Log in with a passkey"                                               |
| `spec:auth#log-in-with-a-passkey/wrong-key`   | the scenario "Wrong key" of that requirement                                          |
| `openspec:proposal`                           | the proposal (also `design`, `tasks`)                                                 |
| `openspec:design#d3`                          | the design's decision "D3 …" (or any heading by its slug)                             |
| `openspec:tasks#2.3`                          | task 2.3                                                                              |
| `walk:the-guard-checks-it`                    | that step of the walkthrough                                                          |
| `walk:the-guard-checks-it/3`                  | the step's third block (paragraph, list, diagram, …)                                  |
| `walk:the-guard-checks-it/2/api`              | node `api` of the diagram that is the step's second block                             |
| `walk:the-guard-checks-it/2~3`                | the third list item of that block (`~3.1`: the first item nested in it)               |
| `walk:what-the-server-refuses/2~r3`           | the third table row of that block (the header does not count)                         |
| `walk:the-browser-signs/1/api`                | the participant `api` of the sequence diagram that is the step's first block          |
| `walk:the-browser-signs/1~m4`                 | the fourth message of that diagram                                                    |
| `walk:the-browser-signs/1~n1`                 | its first note                                                                        |
| `walk:the-data/1/Delivery%20Address`          | the entity `Delivery Address` of an ER diagram                                        |
| `openspec:design#context~r5`                  | the fifth table row in the design's "Context"                                         |
| `openspec:design#open-questions~2`            | the second top-level list item of the design's "Open Questions"                       |
| `openspec:proposal~1`                         | the first list item before the proposal's first heading                               |
| `openspec:tasks#2.3~1`                        | the first list item nested under task 2.3                                             |
| `spec:auth#log-in-with-a-passkey~2`           | the second list item of the requirement's own text (before its scenarios)             |
| `spec:auth#log-in-with-a-passkey/wrong-key~2` | the second step (`- **THEN** …`) of that scenario                                     |
| `asset:login.png`                             | `assets/login.png` (png, jpeg, webp or gif)                                           |

**List items** (`~<n>`, nested `~<n>.<m>`, at most six levels) follow a walkthrough block, an OpenSpec document,
section or task, a requirement or a scenario; never `patch:`, `code:`, `asset:` or a step. Top-level items are
counted through the whole body (two lists of 3 and 2 items give `~1`…`~5`), by position, not by the number an
ordered list shows; task lines and option lines are never items. Mostly comments use them; link one from the story
only when a sentence really is about that item.

**Table rows** (`~r<n>`) follow the same targets, counted from table to table, tables in list items included (never
`~3~r2`). **Messages** (`~m<n>`) and **notes** (`~n<n>`) follow a block that is a sequence diagram, counted in source
order. Link to these three even more rarely than to items: older servers do not resolve them.

Which to use:

- **`patch:`** for what the change did. The reader sees the diff with your sentence beside it.
- **`code:`** for code the change did not touch but the reader needs (the caller, the old guard that stays), and in
  a plan for the code it will change.
- **`spec:` / `openspec:`** for the requirement or decision a step fulfils, once per step where it fits.
- **`walk:`** to point back ("the guard from [the first step](walk:first-the-guard-checks-it)"). Step slugs are the
  heading in lowercase, every run of other characters a `-`; check them with `changebook refs walk`.
- **`asset:`** for mockups and screenshots: put the image under the bundle's `assets/`. Raster only, no SVG.

## Rules

- Paths with a space, `#`, `?`, `%` or parentheses are percent-encoded: `%20`, `%23`, `%3F`, `%25`, `%28`/`%29`. So are
  box ids (`Delivery%20Address`): copy them from `changebook refs walk`.
- Other links may only be `https:`, `http:` or `mailto:`. Relative links and `#heading` links are errors; write a
  heading link as `walk:`.
- No raw HTML in the walkthrough (it is shown as text).
- Link text names the thing: `[the retry loop](patch:src/sync.ts#L40-L58)`, not `[here](…)` or a bare path.

## Mermaid `click` lines

```mermaid
flowchart LR
  cli[changebook publish] --> api[upload route] --> store[(versions on disk)]
  click cli "patch:packages/cli/src/publish.ts#L1-L60"
  click api href "spec:api-bundles#publish-a-version" "The route's requirement"
```

- Two forms: `click <id> "<reference>" ["tooltip"]` and `click <id> href "<reference>" ["tooltip"]`.
- Callback forms (`click id call fn()`, `click id fn`) are errors.
- Links work in `flowchart`/`graph`, `classDiagram` and `stateDiagram-v2`. In other types (sequence, ER, …) a
  `click` line is a warning: link the parts in the text next to it instead.
- The node id must appear in the diagram. Give nodes short ids (`guard`, `api`) and the words in the label.
- No `%%{init: …}%%` directives: the web drops them (a warning).

## Files bundled for context

A `code:` reference to a file the patch does not touch works too: `check`, `publish`, `pack` and `add-patch` first
copy every such file from git at the bundle's head into `files/context/<path>` and remove the copies no reference
names any more, or that the patch now touches (they are under `files/before/` and `files/after/` then). They print
one line, `context: 3 files (src/guard.ts, …)`. Never put files there by hand. Both `#L…` and `#old-L…` name the same
line of such a file. A path that does not exist at head stays unresolved, and so does a binary file or one over
2 MiB.

| Code                | Severity | When                                                                                                     |
| ------------------- | -------- | -------------------------------------------------------------------------------------------------------- |
| `context-touched`   | error    | a file under `files/context/` whose path the patch touches                                               |
| `too-many-files`    | error    | more than 200 context files                                                                              |
| `unused-context`    | warning  | a context file no `code:` reference names                                                                |
| `plan-touches-code` | warning  | a plan (`phase: plan`) whose patch touches files other than plan documents (`openspec/`, Markdown, text) |

In every bundle, a reference to the bundle's OpenSpec change (`openspec:` or `spec:`) counts as mentioning its
touched documents under `openspec/changes/<change>/`, so a plan that links its design gets no `unreferenced-files`
warning for them.

## Mermaid syntax

`changebook check` (and `publish`, `pack`) parses every diagram, without its `click` lines, with Mermaid's own
parser, the version the web renders with.

| Code                | Severity | When                                                                      |
| ------------------- | -------- | ------------------------------------------------------------------------- |
| `mermaid-syntax`    | error    | the diagram does not parse; at the walkthrough line, with Mermaid's words |
| `mermaid-unchecked` | warning  | the parser is not there (the CLI run from source): open the version once  |

## Option lists

`changebook check` checks every option list (see [walkthrough.md](walkthrough.md#asking-the-owner-to-decide)) in
the walkthrough and the OpenSpec documents:

| Code                 | Severity | When                                                                      |
| -------------------- | -------- | ------------------------------------------------------------------------- |
| `option-list-mixed`  | error    | some items of the list start with `( )` or `(*)`, others do not           |
| `option-list-orphan` | error    | nothing before it to answer (first in a step, in a scenario, in a table)  |
| `option-list-twice`  | error    | a second option list for the same question                                |
| `option-count`       | error    | fewer than 2 or more than 6 options                                       |
| `option-duplicate`   | error    | two options with the same words                                           |
| `option-text`        | error    | an option empty, over 80 characters, or with a link, image or nested list |
| `option-recommended` | error    | more than one `(*)` in the list                                           |
| `option-marked`      | warning  | `(x)` instead of `( )`: you never pick, the owner does                    |

A list of `( )` lines meant literally is written `\( )`; then it is no option list.

## Limits

A walkthrough up to 1 MiB, one diagram up to 50 000 characters, up to 5 000 references in a bundle, one asset up to
5 MiB. Files over 2 MiB are left out of `files/` as too large (a warning); say in the story what they are.
