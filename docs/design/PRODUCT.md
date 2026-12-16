# Product

<!-- impeccable:product-schema 1 -->

> Written by a design subagent without an interview, from the orchestrator's brief and from
> `openspec/changes/add-web` and `add-bundle-format`. The owner approved it together with the look-and-feel example
> (`look-and-feel/index.html`), whose wordmark is set in type; phone use is settled in add-web D3.

## Platform

web

## Stack

Angular 22 (standalone, signals, OnPush, Tailwind 4 with design tokens), client-rendered, served by the API on a LAN
(add-web D1). The look-and-feel example (`look-and-feel/index.html`) is plain static HTML/CSS with a little JS.

## Users

- **The owner**: one developer/founder who now mostly reviews the work of AI coding agents: specs, design,
  architecture, then manual testing. Reviews on a laptop most of the time, sometimes on a phone (supported the
  example's way: add-web D3).
- **Coding agents**: publish bundles and new versions, read the owner's feedback. They never use the web view.

## Product Purpose

changebook lets the owner understand a change the way it was built: read the agent's story step by step, see the
diagram, click a box and land on the code that does it, click a requirement and see the spec it fulfils, and from any
line of code see where the story talks about it. When something is off, point at it (a box, a line, a sentence) and
say so. Success: the owner reviews an agent's change faster and more surely than by reading a raw diff, and the
agent gets feedback anchored precisely enough to act on without asking back.

## Positioning

A review tool where the _story_ is the primary artifact and the diff is evidence for it, not the other way around.
Every sentence, diagram node, requirement and design decision is cross-linked both ways with the patch.

The problem it answers: the two biggest issues with AI-generated work are ownership and verification. By the owner's
estimate around 70% of the effort goes into verifying what agents produced, and that verifying is how a person comes
to own the result. changebook is made for that review, in place of a Markdown file in the repository and code checked
alone: guided journeys through a change or a plan, feedback that goes back to the agent by itself, versions with their
feedback rounds, every change kept to revisit, and exactly what changed between versions. It is also the place for the final review of one's own (agent's) work before
anything goes to a pull request: many developers push and open a draft pull request or merge request only to see
their change as a diff, which gives a description, not a story, and explanations that do not link to the code. The
website's hook asks: "Do you often push changes just to see your diff?" The website
(`apps/site`, https://syncrea.ch/changebook) says this to developers and leads who use coding agents.

## Operating Context

- An agent publishes a **bundle** per change: a progressive walkthrough (Markdown + Mermaid, told like a demo), the
  git patch, touched files, optionally the OpenSpec change (proposal, design decisions D1…, delta specs with
  requirements and scenarios, tasks).
- Reference grammar: `patch:<path>#L4-L8`, `code:`, `spec:<capability>#<requirement>`, `openspec:design#d2`,
  `walk:<step>/<block>/<node>`, `asset:`.
- Versions v1, v2… each answer earlier comments. Statuses: draft, in-review, changes-requested, approved, merged,
  closed.
- Comment mode (`c`): comment cursor, innermost target highlights, click / drag over diff lines / select text, a
  composer, pins; drafts sent together as one review round with a verdict (Request changes, Approve, Comment only).
- Keyboard-heavy use: `j`/`k` steps, `n`/`p` threads, `1`–`4` tabs, `v` versions.

## Capabilities and Constraints

- Tabs: Walkthrough, Changes, Spec, Feedback; a context pane opens references beside the story.
- Nothing in a bundle may run script or load from elsewhere (strict Mermaid, sanitized Markdown).
- Single owner, LAN only, behind a passphrase. No dark mode at first (tokens must allow it later).
- Dependencies are deliberately few: Geist / Geist Mono, lucide icons, marked, dompurify, mermaid, highlight.js
  (open question).

## Brand Commitments

- add-web D14: "origami's look by reference": Geist and Geist Mono, a grey ground with white cards, origami's token
  names (`ground`, `paper`, `ink`, `mist`, `seam`, …) defined locally, lucide icons. Status chips: draft grey, in
  review blue, changes requested amber, approved green, merged violet, closed grey outline.
- No name, logo or mark exists yet for changebook: a wordmark in type is enough for now.

## Evidence on Hand

No real bundles yet; all sample content is synthetic and must be labelled as such. No organization names.

## Product Principles

1. The story leads; code is one click away and never replaces the story on screen.
2. Every reference works both ways.
3. Commenting is pointing: the target is the anchor.
4. Precision over decoration: colour only says something (status, diff, a reference's kind, a comment).
5. Keyboard first, mouse equal.

## Accessibility & Inclusion

Usable by keyboard (D12); diff colours readable in high contrast; status always word + colour.
