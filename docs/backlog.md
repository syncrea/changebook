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
