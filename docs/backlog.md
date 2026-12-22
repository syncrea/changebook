# Backlog

Ideas and work we want to do, not yet planned. One entry per idea: a heading, why it matters, and what is known so
far. When an entry is taken up, it becomes an OpenSpec change (`openspec/changes/`) or a commit, and leaves this
file. Newest ideas at the end of their section; reorder freely.

## Next

## Later

### The orchestrate skill publishes plans

The `orchestrate` skill (in the owner's marketplace repository) still says a subagent publishes a
changebook when its work is ready for review. It should also say: the planning subagent publishes its plan as v1, the
orchestrator relays the review, and one finishing subagent publishes the build (as the changebook skill now does).

### Two CLI wording slips

- `changebook address` prints "1 answers waiting" (plural with one).
- The walkthrough skeleton of `init --plan` still says "one ## step per stage"; a plan has one step per decision.

### Comments on the arrows of flowcharts

Boxes are places, and so are the messages of sequence diagrams (`add-rows-and-diagram-parts`); arrows of flowcharts, state
diagrams and relations in class and ER diagrams are not. Left out there (D12) because the format reads boxes, not arrows
(`a & b --> c -- text --> d` needs a real parser), Mermaid's arrow ids have gaps, and thin curves that cross are hard to
hit. A first step could be the arrows that carry words.

### The keyboard keeps its place after a comment is saved

Cancelling the comment box gives the focus back to the place it was about; saving it does not, so the next Tab starts at
the top of the page. Someone who comments by keyboard has to find the place again.

### The store in SQLite, with file contents shared across versions

Every version keeps its own complete folder, so a change with dozens of versions stores the same unchanged files
dozens of times. A table of file contents keyed by their hash, shared by every version of a change, removes that.
Node's built-in `node:sqlite` (no dependency, still marked experimental in Node 24) would be its home, and would also
answer questions across versions and changes (every thread on a file, sizes per version) without walking folders. It
moves the whole store (version folders, the log and its fold, atomic writes, the deleted folder) and needs a migration
and binary backups. `lean-version-index` keeps the reads of a version's index and of one file's parts in
`apps/api/src/app/bundles/store.ts`, so the move stays inside the API's store. Discussed in that change's plan review.
