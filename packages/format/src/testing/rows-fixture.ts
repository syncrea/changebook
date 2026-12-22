// The shared numbering fixture of table rows (add-rows-and-diagram-parts D2): the format's `tableRows` and the web's
// numbering of rendered `<tr>`s are both specced against it. Browser-safe: the web imports it as
// `@changebook/format/testing/rows`.

/** A row the fixture expects; its number is its place in the list, from 1. */
export interface ExpectedRow {
  /** The text of its first cell. */
  readonly name: string;
  /** Its cells as a reader sees them, joined by tabs. */
  readonly text: string;
}

/** One Markdown text of the fixture and the rows it must give. */
export interface RowFixtureCase {
  readonly name: string;
  readonly markdown: string;
  /** Read as `tasks.md`: the rows under a task are the task's. */
  readonly tasks: boolean;
  /** Every body row of the text itself, in document order. */
  readonly rows: readonly ExpectedRow[];
  /** Per task number, the rows under it (tasks mode). */
  readonly taskRows?: Readonly<Record<string, readonly ExpectedRow[]>>;
}

/** The cases every numbering of table rows must agree with. */
export const ROW_FIXTURE: readonly RowFixtureCase[] = [
  {
    name: 'two tables around a list count on, the list does not count',
    tasks: false,
    markdown: `Intro.

| Case            | Answer |
| --------------- | -----: |
| Unknown passkey |    404 |
| \`old\` challenge |    410 |

- a list item
- another one

| Case | Answer |
| ---- | ------ |
| **Revoked** [key](https://example.org) | 403 |
`,
    rows: [
      { name: 'Unknown passkey', text: 'Unknown passkey\t404' },
      { name: 'old challenge', text: 'old challenge\t410' },
      { name: 'Revoked key', text: 'Revoked key\t403' },
    ],
  },
  {
    name: 'tables in a quote and in a nested list item count in their place',
    tasks: false,
    markdown: `> | a   | b   |
> | --- | --- |
> | in a quote | 1 |

- first
  - nested

    | a   | b   |
    | --- | --- |
    | in an item | 2 |

- second

| a   | b   |
| --- | --- |
| after both | 3 |
`,
    rows: [
      { name: 'in a quote', text: 'in a quote\t1' },
      { name: 'in an item', text: 'in an item\t2' },
      { name: 'after both', text: 'after both\t3' },
    ],
  },
  {
    name: 'an empty first cell, a short row and a table with a header only',
    tasks: false,
    markdown: `| a   | b   |
| --- | --- |

| a   | b   |
| --- | --- |
|     | no name |
| short |
`,
    rows: [
      { name: '', text: '\tno name' },
      { name: 'short', text: 'short\t' },
    ],
  },
  {
    name: 'the rows under a task are the task’s',
    tasks: true,
    markdown: `| Group | Owner |
| ----- | ----- |
| 1     | one   |

- [ ] 1.1 The grammar

  | Form | Is |
  | ---- | -- |
  | ~r3  | a row |
  | ~m4  | a message |

- [x] 1.2 Nothing under it

| Group | Owner |
| ----- | ----- |
| 2     | two   |
`,
    rows: [
      { name: '1', text: '1\tone' },
      { name: '2', text: '2\ttwo' },
    ],
    taskRows: {
      '1.1': [
        { name: '~r3', text: '~r3\ta row' },
        { name: '~m4', text: '~m4\ta message' },
      ],
      '1.2': [],
    },
  },
];
