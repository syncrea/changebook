# Backlog

Ideas and work we want to do, not yet planned. One entry per idea: a heading, why it matters, and what is known so
far. When an entry is taken up, it becomes an OpenSpec change (`openspec/changes/`) or a commit, and leaves this
file. Newest ideas at the end of their section; reorder freely.

## Next

### Comments on table rows and on every kind of diagram

- **Tables**: a comment goes on the whole table only. Every row should be a place of its own, as list items are. Rows
  need their own form in the reference grammar: list items are numbered through a whole OpenSpec document, so counting
  rows among them would move the places of existing comments.
- **Diagrams**: only the nodes of flowcharts, class and state diagrams are places (`LINKABLE_DIAGRAMS`, which mixes
  "can have `click` links" with "can be commented on"). Sequence diagrams come first: each participant and each message.
  Then ER diagrams (entities) and others where Mermaid's SVG allows it; the rest keep the comment on the whole. The
  arrows of flowcharts are not places either.

Both add places to the format's contract, so the format, the server, the web, the CLI and the skill change together, and
comments must find their row or message again in the next version.

## Later

### The orchestrate skill publishes plans

The `orchestrate` skill (in the owner's marketplace repository) still says a subagent publishes a
changebook when its work is ready for review. It should also say: the planning subagent publishes its plan as v1, the
orchestrator relays the review, and one finishing subagent publishes the build (as the changebook skill now does).

### Two CLI wording slips

- `changebook address` prints "1 answers waiting" (plural with one).
- The walkthrough skeleton of `init --plan` still says "one ## step per stage"; a plan has one step per decision.

### The store in SQLite, with file contents shared across versions

Every version keeps its own complete folder, so a change with dozens of versions stores the same unchanged files
dozens of times. A table of file contents keyed by their hash, shared by every version of a change, removes that.
Node's built-in `node:sqlite` (no dependency, still marked experimental in Node 24) would be its home, and would also
answer questions across versions and changes (every thread on a file, sizes per version) without walking folders. It
moves the whole store (version folders, the log and its fold, atomic writes, the deleted folder) and needs a migration
and binary backups. `lean-version-index` keeps the reads of a version's index and of one file's parts in
`apps/api/src/app/bundles/store.ts`, so the move stays inside the API's store. Discussed in that change's plan review.
