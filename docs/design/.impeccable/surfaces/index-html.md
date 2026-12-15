---
version: 1
slug: 'index-html'
primary_target: 'index.html'
related_targets: []
---

# Surface: change view (Walkthrough tab), look-and-feel example

Scope: one static page, `index.html`, the change view of one bundle at v2, in review. Mode: Operate with a strong Read component.
Audience/job: the owner reviews an agent's change: reads the story, follows references into the patch and spec, comments by pointing, sends a verdict. Laptop first, phone must work.
Constraints: add-web D13 pins origami's look by reference (Geist + Geist Mono, grey ground with white sheets, origami token names, lucide icons, status chip colours). Light theme only, colours as tokens. D3 layout (header, tabs, step rail, story, context pane).
Unattended: run by a subagent with no question channel; the roll's assigned direction was built without a decision page.

## Direction contract

THESIS: The bundle is a bound engineering notebook of the change: dated entries (versions), numbered pages (steps), cross-references both ways, nothing erased, only struck and initialled, and signed off at the end. Refuses the category default: a diff page with a markdown README bolted on top.

OWN-WORLD: origami's grey ground and white paper sheets, ink text, Geist / Geist Mono. One own colour: copying-pencil violet, the reviewer's indelible pencil, used only for comment mode, pins, drafts and the comment cursor. A highlighter tint marks referenced lines. Status, diff and reference kinds keep their own quiet colours. References are inset chips with a kind glyph and a mono address; "referenced by" lists read like a notebook's "see p." line.

STORY: the owner understands what changed and why, step by step, checks the claim against the exact lines beside it, sees that the v1 remark was answered, points at what is still off, and sends a verdict.

FIRST VIEWPORT: header on the ground: wordmark/breadcrumb, title, status chip, version picker "v2 of 2", facts line (repo, branch, files, +/-, open threads), Compare, Comment (C), Approve as the one primary action. Tabs under it. Below: step rail (left, numbered entries), the story sheet at a fixed reading measure (center), the context pane (right, ~45%) open on the middleware hunk with lines 18-31 highlighted and its referenced-by list.

FORM: candidate 4 of 7 (engineering notebook); seed:c6708c21292ee721. Signature move: comment mode turns the sheets into quad-ruled graph paper in pencil violet, with the pencil comment cursor and the innermost target outlined and labelled. Raises: (Crouwel grid) the layout keeps one 4 px module so the ruling lands on the content's edges; (lexicon) the story keeps a 64ch measure, extra width goes to the pane and margins, never the line, and a guide line names the step in view; (Saville sleeve) nothing is labelled twice; (split-flap) switching versions or panes never reflows the story column; (labanotation) +/- counts drawn as a proportional bar; (title-card wall) a reference's target lifts while its neighbours stay quiet.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
