// The shared numbering fixture of list items (add-list-items-and-quick-decisions D2, D6, "Risks"): the format's
// `listItems` and the web's numbering of rendered `<li>`s are both specced against it. Browser-safe: the web
// imports it as `@changebook/format/testing/items` (the `./testing` barrel reads the examples with node:fs).

/** An item the fixture expects: its path (`3.1`), its reader's text, and the option ids of a decision. */
export interface ExpectedItem {
  readonly path: string;
  readonly text: string;
  readonly options?: readonly string[];
  /** The id of the option marked `(*)`. */
  readonly recommended?: string;
}

/** One Markdown text of the fixture and the numbering it must give. */
export interface ItemFixtureCase {
  readonly name: string;
  readonly markdown: string;
  /** Read as `tasks.md` (task lines are not items). */
  readonly tasks: boolean;
  /** Every item, parents before their children, in document order. */
  readonly items: readonly ExpectedItem[];
  /** The option ids of a top-level option list (the text's own decision). */
  readonly options?: readonly string[];
  /** Per task number, the paths of the items under it (tasks mode). */
  readonly taskItems?: Readonly<Record<string, readonly string[]>>;
}

/** The cases every numbering of list items must agree with. */
export const ITEM_FIXTURE: readonly ItemFixtureCase[] = [
  {
    name: 'nested lists, a quote, an ordered list starting at 3 and options',
    tasks: false,
    markdown: `Intro paragraph.

- First
- Second
  - Second, nested one
  - Second, nested two
    - Deeper
- Should publish refuse a bundle without a walkthrough?
  - ( ) Yes, refuse it
  - (*) No, warn only

A paragraph between the lists.

3. Ordered three
4. Ordered four

> - Quoted item

- ( ) In memory
- ( ) On disk
`,
    items: [
      { path: '1', text: 'First' },
      {
        path: '2',
        text: 'Second\nSecond, nested one\nSecond, nested two\nDeeper',
      },
      { path: '2.1', text: 'Second, nested one' },
      { path: '2.2', text: 'Second, nested two\nDeeper' },
      { path: '2.2.1', text: 'Deeper' },
      {
        path: '3',
        text: 'Should publish refuse a bundle without a walkthrough?',
        options: ['yes-refuse-it', 'no-warn-only'],
        recommended: 'no-warn-only',
      },
      { path: '4', text: 'Ordered three' },
      { path: '5', text: 'Ordered four' },
      { path: '6', text: 'Quoted item' },
    ],
    options: ['in-memory', 'on-disk'],
  },
  {
    name: 'task rows are not items; what is under a task is the task’s',
    tasks: true,
    markdown: `## 1. Format

- [ ] 1.1 The grammar
  - Parse the item path
  - Format it back
- [x] 1.2 The items
- A note that is not a task
  - Its detail
`,
    items: [
      { path: '1', text: 'A note that is not a task\nIts detail' },
      { path: '1.1', text: 'Its detail' },
    ],
    taskItems: { '1.1': ['1', '2'], '1.2': [] },
  },
];
