# Backlog

Ideas and work we want to do, not yet planned. One entry per idea: a heading, why it matters, and what is known so
far. When an entry is taken up, it becomes an OpenSpec change (`openspec/changes/`) or a commit, and leaves this
file. Newest ideas at the end of their section; reorder freely.

## Next

### A leaner version index

The stored index of `add-plan-phase` v3 (151 touched files, +11k lines) is 33 MB of JSON: `targets` 21 MB, `patch`
6.6 MB, `contents` 5 MB. Parsed it takes about 170 MB, and placing comment threads loads it whole. That crashed the
server on 2026-12-15 (Node's default heap, 256 MB in the 512 MB container). The hotfix (`5507470`: requests share
one read; `5799136`: the image sets a 384 MB heap) only buys headroom. Find out what `targets` holds per line and who
reads it (web version payload, API placement, CLI `refs`), then store less: derive per-line targets on demand, or give
placement a slimmer source. Bumps `INDEX_VERSION` if the stored shape changes.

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
