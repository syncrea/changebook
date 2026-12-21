# Writing the walkthrough

`walkthrough.md` is the story of the change. The owner reads it first, clicks from it into the code, and comments
on its sentences, boxes and lines. A bundle usually starts as a plan: the walkthrough tells what will happen and why
(see [A plan walkthrough](#a-plan-walkthrough)). Once the code is committed it tells what happened: write the build's
walkthrough when you know the whole change.

## The structure

- **Title**: exactly one `#` heading, first in the file. Usually the change's title.
- **Intro**: everything before the first `##`. The problem, the result the owner will see, and for anything beyond
  a handful of files an overview diagram of the parts and how they connect, with linked nodes.
- **Steps**: each `##` heading starts a step. Its slug (the heading in lowercase, runs of other characters as `-`)
  is how `walk:` references and comments name it, so settle the headings before you link back to them.
- **Blocks**: the paragraphs, lists, tables, code blocks, images and diagrams of a step, numbered from 1. Comments
  attach to blocks; keep paragraphs short so a comment can point at one thought.
- **List items**: every item of a list is a place of its own (`walk:<step>/2~3`, nested `~3.1`), in the walkthrough
  and in every OpenSpec document. Put separate points in separate items, so a comment can name one.
- **Table rows**: every row below the header is a place too (`walk:<step>/2~r3`), in the same documents. One point per
  row, and a first cell that names it ("Counter went down", not "3"): the comment is shown with that name, and stays
  with the row when you rewrite the other cells.
- Markdown is CommonMark with GFM tables and task lists. No raw HTML.

## Telling it like a demo

Plan the story before writing: list the ideas in the order a reader needs them, then write one step per idea.

- **Start from what the owner sees.** The intro says what was wrong or missing and what is different now, in the
  owner's terms (a command, a page, a behaviour), before any code.
- **Then the order it was built, or the order it is best understood**: the core first, then what builds on it,
  then the edges. "First we …", "Then we needed …, because …", "That broke …, so …". A detour that taught something
  (an approach that failed) earns a sentence, not a step.
- **One idea per step.** The heading says what happens, as a sentence: "The guard checks the passkey", not
  "Guard changes" or "src/guard.ts". 50 to 250 words; over 400 the check warns (split it).
- **Why over what.** The diff already shows what changed. Say why it is done this way, what you rejected and why,
  what assumption it rests on, and what deserves a critical look ("the timeout of 30 s is a guess").
- **Every step points at the code that does it**, at the exact lines. A step without a reference or a diagram gets
  a warning.
- **Tie steps to the plan.** Where a step fulfils a requirement or a design decision, link it once
  (`spec:…`, `openspec:design#d2`). Where the build departed from the plan, say so in that step.
- **Keep the plan's decision headings** in the build: the owner's threads on a plan step stay at their place when
  the heading is the same. Rewrite the blocks from "will" into what happened; add steps where the build needed more.
- **Cover every touched file.** Mention each file somewhere: in a step, a diagram's click, or a short list in the
  last step ("Also touched: the fixtures and the changelog"). `check` warns about files the story never names.
- **Show what can be seen**: mockups in a plan, screenshots of the result in a build, in the step they belong to (see
  [Pictures](#pictures)).
- **End with how it was verified**: the tests that cover it (link them), a manual check, the preview's URL, and what is left open or not checked.

Write plainly: short sentences, the product's own words, no marketing, no restating the diff line by line.

## Diagrams

A diagram is worth it wherever a reader would otherwise build the picture in their head: several parts talking to
each other, a flow with branches, a lifecycle, a data shape. Aim for at least one per walkthrough (`check` warns
otherwise), at most one per step.

| What you want to show                             | Diagram                | Can have click links | Can be commented on                |
| ------------------------------------------------- | ---------------------- | -------------------- | ---------------------------------- |
| The parts and how they connect (overview)         | `flowchart LR` or `TD` | yes                  | boxes                              |
| A flow with decisions                             | `flowchart TD`         | yes                  | boxes                              |
| A conversation between parts (client, API, store) | `sequenceDiagram`      | no                   | each participant, message and note |
| A lifecycle (states and what moves between them)  | `stateDiagram-v2`      | yes                  | states                             |
| Data shapes and their relations                   | `classDiagram`         | yes                  | classes                            |
| Database tables and their relations               | `erDiagram`            | no                   | entities                           |

The named boxes of C4, architecture (services only), requirement, kanban and block diagrams can be commented on too, not
linked. Everywhere else (arrows outside sequence diagrams, `alt` and `loop` frames, gantt, mindmap, pie, …) a comment
goes on the whole diagram.

- Under about 15 nodes. Labels in plain words ("checks the passkey"), not identifiers alone.
- Short node ids (`guard`, `store`) and the label in brackets; quote labels that contain punctuation:
  `api["POST /api/login (passkey)"]`.
- Link every node that stands for code with a `click` line to its lines (`patch:` for changed code, `code:` for
  unchanged code, `spec:` for a requirement). Where a diagram cannot have click links, link the
  parts in the sentence below it.
- Give every message of a sequence diagram words: the owner comments on single messages.
- No `%%{init}%%` directives, no styling: the web gives every diagram the same look.
- No Mermaid keywords as node ids (`graph`, `end`, `class`, `style`, `subgraph`, …): write `msgraph`, not `graph`.
- `changebook check` parses every diagram with Mermaid's own parser (the version the web uses) and reports
  `mermaid-syntax` at the walkthrough line. If it warns `mermaid-unchecked` (the parser is missing), open the
  published version once to see each diagram render.

## Pictures

When a change has something to see, its walkthrough shows it (SKILL.md, "Pictures", says when and what). `check` warns
`no-picture` when interface files are touched, or a plan refers to some, and the story shows none.

- **Where the pictures come from**, in this order: the project's own design tool or skill; its running app, preview or
  component gallery; a plain HTML mockup in the product's styles. Take the screenshot with what the project has (its
  browser tests, a browser tool of yours, a headless browser).
- **A mockup is labelled as one** ("The planned login page"), so nobody takes it for the result. Use realistic content,
  never lorem ipsum, and no real people's data or secrets.
- **Before and after** as two images in one step, same size, same content, same scroll position. A change of a few
  pixels needs a close crop, not the whole page.
- **Phone and desktop** when the change shows on both; each state that behaves differently (empty, loading, error).
- **One sentence with each picture** says what to look at. The alt text says what it shows.
- **Several designs to choose from**: one picture per design, each named, then the question with the names as options.
- PNG, JPEG, WebP or GIF, up to 5 MiB each, no SVG. Name files by what they show: `login-before.png`,
  `login-after.png`, `login-phone.png`.

```markdown
## The login page offers a passkey first

The passkey button comes before the password form, because it is the faster way in.

![The login page today, with the password form only](asset:login-before.png)

![Mockup of the login page: the passkey button above the password form](asset:login-planned.png)
```

## Asking the owner to decide

When the work leaves a question with a few clear answers, put the answers as `( )` lines right under the question.
The owner picks one in place with a click; the pick reaches you as a thread.

```markdown
## Open Questions

- Should an empty name (`--name ""`) fall back to the world too? I'd fall back: an empty value is almost always a
  script passing an unset variable.
  - (\*) Yes, fall back
  - ( ) No, greet the empty name
```

- **Where**: nested under the list item that asks (as above); at the top level of a walkthrough step, right after
  the paragraph that asks (the options belong to that paragraph and are not a block of their own); at the end of a
  design section, for that section (a decision `D3 …` that is still open). Typically in the design's "Open
  Questions". Never in a scenario, never first in a step.
- **When**: a question whose answers are few and clear ("refuse or warn", "in memory or on disk"). Not for open
  questions ("how should the cache work?": ask in prose), and never to ask for approval of the whole change: that
  is the review's verdict.
- **Shape**: a bullet list, every item one line `( ) <words>`; 2 to 6 options, each up to 80 characters, distinct,
  no link, image or nested list. Never `(x)`: you do not pick, the owner does.
- **Recommend at most one** with `(*)`, and only when you have a reason to prefer it; say the reason in the
  question's text, as above. When the answers are a matter of taste, mark none. Prettier writes `(*)` as `(\*)`;
  both work.
- A list of `( )` lines that is not a question (a literal example) is written `\( )`.
- `changebook check` reports a malformed option list (`option-*` codes, see [references.md](references.md));
  `changebook refs --items` shows each decision with its options, so you can see what the owner will see.

## A plan walkthrough

A plan's walkthrough tells the owner what will happen, so they can approve it before anything is built. The owner
reviews the decisions, so give each one a place to comment on.

- **Title and intro**: the change's title (": the plan" may follow it); the problem, and what the owner will get once
  it is built. An overview diagram of the parts it will touch, linked with `code:` to where they are today.
- **One step per decision**, its heading the decision as a statement that stays true after the build ("A missing
  value falls back", not "We will make a missing value fall back"); the build keeps the heading. Then why, in its
  own paragraph, and a paragraph of its own starting with **"What this rejects:"**: the alternatives and why not.
  Link the decision in the design (`openspec:design#d1`) and the requirement (`spec:…`).
- **What will change where**, linked to the existing code with `code:` (the function that will take a parameter,
  the caller that will pass it): in the decision's step, or a step of its own as a list, one file or part per item.
  `check` copies each referenced file the plan does not touch into the bundle (`files/context/`), so the owner can
  open it and comment on its lines. Find the lines with `changebook refs code --file <path> --match <text>`. A file
  the plan will create has no lines yet: describe it in words or in the OpenSpec change.
- **The planned design in pictures**, in the decision's step, when there is something to see: mockups next to a
  screenshot of today (see [Pictures](#pictures)). The owner approves the look here, before it is built.
- **The open questions at the end**, in a step of their own: one list item per question, its options as `( )` lines
  under it, a recommendation with `(*)` and the reason in the question (see
  [Asking the owner to decide](#asking-the-owner-to-decide)). "None left" when there are none.
- **"How it will be verified"** as the last step, instead of "How it was verified": the tests that will cover it, the
  manual check, what will stay unchecked.
- **No code in the plan's patch**: only the plan documents (the OpenSpec change, or the project's own plan or design
  file). `check` warns `plan-touches-code` otherwise; commit the
  code with the build.
- Each point a separate block or list item (problem, decision, reason, rejection, question), so a comment names one.

When the plan is approved, the same walkthrough becomes the build's (`changebook phase build`): keep each decision's
step and heading, rewrite it into what happened with `patch:` references, say where the build departed from the plan,
turn the open questions into what was decided (or drop the step once the design says it), and "How it will be
verified" into "How it was verified".

### A model plan walkthrough

The hello change as a plan (the repository's `examples/hello-plan`, which `check` passes without a finding):
`src/greet.ts` is not touched yet, so the references are `code:` into the file as it is.

````markdown
# Greet someone by name: the plan

`hello` greets only the world. The plan: `hello --name Ada` greets Ada, and without `--name` nothing changes.

## The greeting takes an optional name

[`greet`](code:src/greet.ts#L1) takes no argument today. It will take an optional `name` and fall back to
`world`, so every caller that passes nothing keeps its output ([requirement](spec:greeting#greet-by-name)).

What this rejects: a second function `greetName`. Two ways to greet, and every caller would have to pick one.

## The command line passes it on

```mermaid
flowchart LR
  argv[argv] --> main[main reads --name] --> greet[greet name]
  click main "code:src/greet.ts#L3-L5"
  click greet "code:src/greet.ts#L1"
```

[`main`](code:src/greet.ts#L3-L5) will take `argv`, look for `--name` and hand the next argument to `greet`.

What this rejects: an argument parser library. One flag does not need a dependency.

## A missing value falls back

`--name` without a value greets the world, as if no name was given ([the decision](openspec:design#d1)): a
script that passes an unset variable keeps working.

What this rejects: an error for a missing value. It would break such scripts for a greeting.

## Open questions

- Should an empty name (`--name ""`) fall back to the world too ([in the design](openspec:design#open-questions))?
  I'd fall back: an empty value is almost always a script passing an unset variable, as in the step before.
  - (\*) Yes, fall back
  - ( ) No, greet the empty name

## How it will be verified

- By hand: `hello`, `hello --name Ada`, `hello --name` and `hello --name ""`.
- The [tasks](openspec:tasks) are ticked when both parts are built.
````

In the build (v2, `examples/hello-plan-v2`) the steps keep their headings: "The greeting takes an optional name"
links `patch:src/greet.ts#L1-L2`, "Open questions" says what was decided, "How it was verified" says what was run and
links the requirement, and the version note says "Built as planned" or names the deviations.

## A model walkthrough of a finished change

An illustrative change (not a real product): a web app gets passkey login. It shows an overview diagram in the
intro, a step per idea, a sequence diagram, a state diagram, links back, and the verification at the end.

````markdown
# Log in with a passkey

People could log in only with a password, and a third of the support requests were resets. Now the login page
offers "Use a passkey": the browser asks for the fingerprint or the device PIN and the person is in. Passwords
still work, so nobody is locked out while they add a passkey.

```mermaid
flowchart LR
  page[login page] --> challenge[server hands out a challenge]
  page --> browser[browser signs it]
  browser --> guard[guard checks the signature]
  guard --> session[session starts]
  guard --> store[(passkeys)]
  click page "patch:web/src/login/login-page.ts#L30-L58"
  click challenge "patch:src/passkey/challenge.ts#L1-L42"
  click guard "patch:src/auth/guard.ts#L12-L30"
  click store "patch:src/passkey/store.ts"
  click session "code:src/auth/session.ts#L8-L20"
```

## First the server hands out a challenge

A passkey login starts with a random challenge, so a signature cannot be replayed. The
[challenge](patch:src/passkey/challenge.ts#L1-L42) is 32 random bytes, kept for 2 minutes in memory and used at most
once ([requirement](spec:auth#a-challenge-is-used-once)).

We keep challenges in memory, not in the database: a restart only costs the people who were logging in at that
moment a second try (see [the decision](openspec:design#d2)). With more than one server this has to change.

## Then the browser signs it

```mermaid
sequenceDiagram
  participant P as login page
  participant A as API
  participant B as browser
  P->>A: ask for a challenge
  A-->>P: challenge
  P->>B: sign it with a passkey
  B-->>P: signature
  P->>A: signature and passkey id
  A-->>P: session or refusal
```

The [login page](patch:web/src/login/login-page.ts#L30-L58) asks the API for a challenge and hands it to the
browser's passkey prompt. If the person cancels the prompt, the page falls back to the password form instead of
showing an error, because a cancel is a choice, not a failure.

## The guard checks the passkey

The [guard](patch:src/auth/guard.ts#L12-L30) looks the passkey up in the [store](patch:src/passkey/store.ts),
checks the signature against the challenge, and refuses a counter that did not go up, which is how a cloned
passkey shows ([scenario](spec:auth#log-in-with-a-passkey/a-cloned-key)). Only then does it start the
[same session as a password login](code:src/auth/session.ts#L8-L20); nothing after the login knows how the person
got in.

Look critically at [the counter check](patch:src/auth/guard.ts#L22-L26): some passkeys always report 0, so a
counter of 0 is accepted every time.

## A passkey moves from added to revoked

```mermaid
stateDiagram-v2
  [*] --> added
  added --> used: first login
  used --> used: login
  added --> revoked: person removes it
  used --> revoked: person removes it
  click added "patch:src/passkey/store.ts#L10-L24"
  click revoked "patch:src/passkey/store.ts#L40-L52"
```

A person adds a passkey on the account page and can [revoke](patch:src/passkey/store.ts#L40-L52) it there. A
revoked passkey stays in the table, so the guard can tell "revoked" from "unknown" in its refusal.

## Passwords stay

Removing passwords was the plan's first idea ([proposal](openspec:proposal)); we kept them, because people without
a passkey-capable device would be locked out. The [login page](walk:then-the-browser-signs-it) shows the passkey
button first and the password form below it:

![The login page: the passkey button, below it the password form](asset:login-page.png)

## How it was verified

- [The guard's specs](patch:src/auth/guard.spec.ts) cover a good signature, a wrong one, a replayed challenge and
  a counter that went down.
- By hand in the preview (https://preview-passkey.example.test): added a passkey, logged in, revoked it, was
  refused.
- Also touched: [the migration](patch:migrations/0012-passkeys.sql) for the passkeys table.
- Open: more than one server needs the challenges in a shared store (task
  [3.2](openspec:tasks#3.2) is left for that).
````

What makes it work: the intro answers "what changes for me" before any code; each heading says what happens; the
overview links every box; the sequence diagram is explained in the text that links its parts; "look critically
at" points the owner where their attention is worth most; the last step names the tests, the manual check, the
one file the story had not mentioned, and what is still open.
