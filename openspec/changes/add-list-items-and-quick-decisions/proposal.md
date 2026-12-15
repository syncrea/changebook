# Proposal: comments on list items, and quick decisions

## Why

Much of what the owner reads is a list: the open questions of a design, the "What Changes" of a proposal, the
bullets of a walkthrough step, the WHEN/THEN lines of a scenario. Today a list is commented only as a whole (the
walkthrough block, or the whole OpenSpec section it stands in), so a remark on the third open question says "the
third one" in prose and the agent has to guess which. Every list item should be a place of its own.

Many of those items are questions with only a few possible answers ("with or without authentication?", "yes or
no?"). The owner answers them by typing the answer into a comment, and the agent reads the answer back out of
prose. If the agent declares the possible answers right under the question, the owner can just pick one, and the
agent gets the decision as data.

## What Changes

- **List items are targets** (D1–D3): every item of every list in rendered Markdown (walkthrough blocks, proposal,
  design and tasks sections, requirements, scenarios), nested items too, gets a reference: the target that holds the
  list, then `~` and the item's path (`openspec:design#open-questions~3`, `walk:the-guard/2~1.2`). Its text is the
  comment's snapshot; anchors on items are placed into later versions like any other (same, moved, changed,
  outdated), following an item by its text when items are inserted or reordered.
- **Quick decisions** (D4–D9): the agent writes the possible answers right under an item, a paragraph or a design
  decision as a list of `( ) answer` lines, and may mark the one it
  recommends `(*)`. Plain Markdown shows that as radio-like bullets; `changebook check`
  validates it; the web shows a small control instead, and the owner picks. A pick is an ordinary comment thread on
  that item that carries a structured choice (which option, and an optional note); it is a draft until the review is
  sent, and can be changed or withdrawn until then. One choice per item.
- **The agent reads decisions** (D10): `changebook comments` names item places ("design 'Open Questions', item 3")
  and prints a decision with its question, its options and the chosen one (text and `--json`). The skill teaches
  how to declare options and how to act on a decision.
- **Open decisions at a glance** (D11): the web counts the decisions of a version nobody has answered yet and lists
  them in the Feedback tab; the review dialog says how many are still open.

## Capabilities

### New Capabilities

None. Every part extends a capability of the open changes.

### Modified Capabilities

- `bundle-references` (`add-bundle-format`): the item path in the grammar; item targets in the index.
- `bundle-format` (`add-bundle-format`): the option list syntax.
- `bundle-checks` (`add-bundle-format`): the checks of option lists.
- `comment-anchors` (`add-bundle-format`): item targets, their placement, options in a decision's anchor.
- `api-comments` (`add-api`): a comment may carry a choice; one decision per target.
- `web-comments` (`add-web`): items in comment mode, the decision control, the count of open decisions.
- `cli-server` (`add-cli`): item places and decisions in `comments`.
- `cli-bundles` (`add-cli`): `refs --items`.
- `agent-skill` (`add-agent-skill`): declaring options and acting on decisions.

## Impact

- `packages/format`: the grammar (`src/references/parse.ts`), a new `src/markdown/items.ts` (list items and option
  lists), the parsers (`src/walkthrough/parse.ts`, `src/openspec/parse.ts`), the index (`src/index/build.ts`,
  `resolve.ts`, `types.ts`; `INDEX_VERSION` 2, so the server rebuilds stored indexes), anchors
  (`src/anchors/anchor.ts`), checks (`src/checks/content.ts`), the contract (`src/contract/comments.ts`,
  `common.ts`), the example bundles and `README.md`.
- `apps/api`: the log's comment lines carry a choice (`src/app/bundles/log.ts`), the thread fold, the comments
  service and controller.
- `apps/web`: rendering of items and option lists, comment mode on items, a decision control, the open-decision
  count.
- `packages/cli` and `plugin/`: places and decisions in `comments`, `refs --items`, the skill and its references,
  the rebuilt `plugin/bin/changebook`.
- No new dependency. Bundles stay format 1: a bundle without option lists means what it meant; a reader of the old
  index rebuilds it (`INDEX_VERSION`).
