# Testing Guidelines

What we test in changebook, at which level, and what we leave alone. It guides every new test and is the yardstick
for judging the ones we have. Tests are Vitest `*.spec.ts` files next to the source (Angular specs in `apps/web` run
under the Angular test builder).

## Principles

- **A test protects behaviour that matters and that could break.** If no plausible change to the code would make
  it fail, or if its failing would not point at a real problem, it is not worth keeping.
- **Coverage is a consequence, never a target.** A good baseline comes from testing the logic and the risky edges;
  we never write a test to colour a line.
- **One good test beats five near-duplicates.** Variants of one behaviour go into one `it.each` table or one test
  with several assertions.
- **Test at the cheapest level that can catch the bug.** Logic is tested as a pure function; a temp folder, the
  API's test app or a browser is only used for what needs them.
- **Test what the code does, not how it does it.** Assert on results, files written, answers given, calls refused,
  never on which private helper ran or how often a mock was called, unless that call is the behaviour (the CLI must
  send exactly this request to the API).

## The pyramid

| Level        | Share     | What it is in changebook                                                                                                                                                                                                                                                   |
| ------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (cheap) | about 70% | Pure functions with no I/O: the patch, walkthrough and OpenSpec parsers, slugs, reference parsing and resolution, the index and back-links, checks, anchor placement, version comparison, zod schemas, web stores and pure helpers. Milliseconds each.                     |
| Integration  | about 25% | Real code with real local I/O: bundle folders and throwaway git repositories in temp folders, archives read and written, the API's test app (`test-app.spec-support.ts`) with a temp data folder, CLI commands against the test app, concurrent publishes and log appends. |
| Expensive    | about 5%  | Docker and the image smoke check, runs of the built CLI or built API, Mermaid rendering in a browser environment, Angular components rendered in a test bed.                                                                                                               |

Where each kind of behaviour belongs:

- Decisions (allow, refuse, ask, rank, schedule, merge, word) are unit tests: take the inputs, check the answer.
- That the decision is wired in (the API really refuses, the controller really answers 403, the command really
  writes the file) is one integration test per path, not one per input. The input table stays at unit level.
- Expensive tests check only what nothing cheaper can: the image starts, Mermaid's SVG holds the nodes
  we look for, the built bundle runs. An expensive test that repeats what a unit or integration
  test already checks, or that could be written as one, is a candidate for deletion.
- Angular components: logic lives in stores, computed signals and pure functions, and is tested there. A
  component spec renders only when the behaviour is the interaction itself (a keyboard path, focus, an emitted
  output that depends on user input) and nothing cheaper can show it.

## What we test

**Security rules that must fail closed.** Bundles come from agents and are rendered in the owner's browser; the
passphrase guards everything. Each of these needs tests for the refusal, not only for the allowed path:

- Auth: a wrong passphrase, a revoked or expired token, a credential from an earlier passphrase, the rate limit,
  a cookie request without the CSRF header; the passphrase and tokens never appear in files, logs, errors or output.
- Archives: links, devices, `..`, absolute paths, duplicates, sizes beyond the limits, all refused before anything
  is written (`packages/format/src/archive`).
- Serving files: only paths that exist in a version, never a path joined from the URL.
- Rendering: raw HTML, `javascript:` and other schemes, event attributes, Mermaid callbacks and directives never
  reach the page.
- Publishing: a version that is not the next one, a bundle with errors, an answer to an unknown thread; nothing
  half-written stays.

**Non-trivial logic.** Parsing (git's diff output, the walkthrough's steps and blocks, OpenSpec documents, CLI
argument shapes the commands own), slugs and reference resolution, back-links, anchor placement across versions,
version comparison, the status transitions, folding a bundle's log, the long-poll wait.

**Contracts at boundaries.** Zod schemas for external input when the schema has real rules (refinements,
defaults that change meaning, unions, transforms); the API's bodies and event shapes
(`@changebook/format/contract`); the bundle format and back-compat (bundles of an older format version, an older
log, still read).

**Regression tests.** A bug that happened gets a test that fails without the fix. Name the behaviour, not the
ticket.

**Risky edge cases.** Empty and huge input, unicode and odd whitespace in names, concurrency (two writers, a held
lock, a stale lock file), partial failure (one of three calls fails, a write interrupted half way), time
boundaries, missing optional config.

**One happy-path integration per feature or command.** Every CLI command gets one run against the API's test app
or a throwaway repository; every route one success path through the test app. Further cases of the same command go
to unit tests of its logic.

## What we do not test

- **Configuration and constants.** That a default is X, that a map has a key, that a list of words, labels, colours,
  tokens or i18n strings contains an entry, that a schema has a field.
- **The obvious.** Getters, pass-through wrappers, a function that only calls another, re-exports, type shapes the
  compiler already checks, a constructor storing its arguments.
- **The frameworks and libraries.** Angular renders a binding, a signal updates, `computed` recomputes, NestJS DI
  wires a provider, a decorator adds a route, zod rejects a number in a string field of a trivial schema, Node's
  `fs` writes a file, Vitest's mocks return what they were told.
- **Mocks instead of behaviour.** A test whose only assertions are `toHaveBeenCalled` on a mock it set up, with
  no observable result, checks the test, not the code.
- **Static markup.** Snapshots of templates, "renders the title", "has a button", CSS classes present.
- **Exact UI copy.** The wording of a label, a hint or a message. Test that the right message is chosen (which of
  several), not its letters. Wording functions with real branching (picking the label of a placement among cases) count as
  logic, but one assertion per branch is enough.
- **Restating the implementation.** A test that rebuilds the expected value with the same code it tests.
- **Near-duplicates.** Several tests of the same branch with different values. Keep the strongest, or fold them
  into one `it.each`.

## Baseline per area

| Area     | Minimum                                                                                                                                                                                                                                           | Not needed                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `format` | Every parser on real git output and odd input, every reference kind resolving and failing with its reason, every check code, every archive refusal, anchor placement (same, moved, changed, outdated), comparison. The densest tests in the repo. | Each finding's exact text.                                          |
| `cli`    | One run per command against a throwaway repository or the API's test app; argument shapes the command parses itself; exit codes.                                                                                                                  | That a command calls the library; help text.                        |
| `api`    | Every auth refusal, publishing's all-or-nothing rules and crash recovery, status transitions, comments and reviews, per route one success path through the test app. Services with logic get unit tests.                                          | Module wiring, DI, that a route exists.                             |
| `web`    | Stores and pure functions in `src/app/data` and `shared` (state from events, comment-mode targeting, selection to quote, the rendering pipeline's sanitizing). A part gets a spec for its interaction logic (keyboard, focus, emitted values).    | Templates, bindings, that a component is created, signals updating. |
| `image`  | The smoke check: the image starts, publishes and serves.                                                                                                                                                                                          | Anything a test of the API already covers.                          |

## Rating rubric

Rate each `it` (or each `it.each` as one) from 1 to 10. **6 is the bar to keep.** A 6 means: the test checks real
logic, a real edge case or a real contract, at a sensible level, and no other test in the same file already checks
the same thing. Duplicates are judged **within the same file only**.

| Rating | Looks like                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 10     | A fail-closed security check (refused without a credential, passphrase absent from output, path outside refused, hostile archive refused) or a regression test for a real bug, at the cheapest fitting level.          |
| 8      | Non-trivial logic with a risky edge (lines moved across versions, concurrent publishes, unicode path, a crash half way), a back-compat bundle format, an API contract, or the one happy-path integration of a command. |
| 6      | Ordinary but real logic: a branch of a parser, resolver, comparison or state machine; a schema rule that is ours (a refinement, a transform); a store transition. Not duplicated in the file.                          |
| 5      | Real logic but nearly covered by a stronger test in the same file, or an expensive test (browser, Docker, rendering, built CLI) of something a cheap test could check.                                                 |
| 3      | Restates the implementation, asserts only that mocks were called, checks the exact wording of UI text, or checks a framework behaviour with a thin layer of ours on top.                                               |
| 1      | Asserts a constant, a default, a label or list entry, a getter, that a component or provider is created, or a static snapshot.                                                                                         |

Quick-decision rules (apply the first that fits, then adjust by at most one point):

- Asserts only a constant's value, a default, or that a map, list or manifest contains an entry → **≤ 2**.
- "should create", "renders", a markup snapshot, a CSS class present → **≤ 2**.
- Only `toHaveBeenCalled`/`toHaveBeenCalledWith` on mocks, no observable result → **≤ 3**, unless the call is the
  behaviour (the exact request the CLI sends, the exact event the API emits) → judge as logic.
- Exact UI copy of a single fixed string → **≤ 3**; choosing between several messages by input → judge as logic.
- Tests Angular, NestJS, zod, Node or Vitest more than our code → **≤ 3**.
- Function under test only forwards to another → **≤ 3**.
- Security or fail-closed check (refusal, redaction, containment, sanitizing, CSRF, rate limit) → **≥ 8**,
  unless it is a near-duplicate in the same file → **5**.
- Regression test named or commented as a bug that happened → **≥ 8**.
- Edge case on unicode, empty/huge input, concurrency or partial failure in real logic → **≥ 7**.
- Back-compat of a file or wire format → **≥ 7**.
- Near-duplicate of a stronger test in the same file (same branch, other values) → **≤ 4**; the strongest of the
  group keeps its rating. An `it.each` table counts as one test.
- Expensive test (Docker, built CLI or built API, browser rendering, Angular test bed rendering) that checks
  what a cheaper test in the repo checks or could check → **−2**, and **≤ 5** if a cheaper test of it exists in the
  same file.
- Second or later happy path of the same command at integration level, with nothing new → **≤ 4**.

## Writing new tests

- Put the spec next to the source as `<name>.spec.ts`. Write it when the code has logic worth protecting; a file
  without such logic needs no spec.
- Prefer pure-function tests. If the logic is buried in a class, a controller or a component, move it out into a
  function and test that.
- Use the shared helpers instead of writing your own: the example bundles (`examples/`) and the throwaway-repository
  helper for bundles, `test-app.spec-support.ts` in the API (a backend with a temp data folder, a session and a
  token), the mock API in the web.
- Variants of one behaviour go in one `it.each` table.
- A bug fix comes with the test that fails without it.
- Test names state the behaviour ("refuses an archive with a symbolic link"), not the method.
- No real organization data in fixtures, and no passphrase or token in test output (`CLAUDE.md`).
- Before adding an expensive test, ask which cheaper level could catch the same bug.
