import { indexBundle, versionSource } from '../index/build.js';
import type { VersionSource } from '../index/types.js';
import { buildBundle } from '../testing/build-bundle.js';
import {
  anchorPartsOf,
  placeAnchor,
  type Anchor,
  type Placement,
} from './anchor.js';

const version = (walkthrough: string, design?: string): VersionSource =>
  versionSource(
    indexBundle(
      buildBundle({
        files: { 'src/a.ts': { before: 'a\n', after: 'b\n' } },
        walkthrough: `# T\n\n${walkthrough}\n`,
        ...(design === undefined
          ? {}
          : {
              extra: { 'openspec/design.md': design },
              json: { openspec: 'x' },
            }),
      }),
    ),
  );

const place = (
  target: string,
  from: VersionSource,
  to: VersionSource,
  quote?: Anchor['quote'],
): Placement => {
  const parts = anchorPartsOf(from, target, quote);
  if (!parts.ok) throw new Error(parts.error.reason);
  return placeAnchor(
    {
      version: 1,
      target,
      ...parts.value,
      ...(quote === undefined ? {} : { quote }),
    },
    from,
    to,
  );
};

const table = (...rows: readonly string[]): string =>
  ['| Package | Does | Who |', '| --- | --- | --- |']
    .concat(rows.map((row) => `| ${row} |`))
    .join('\n');
const FORMAT = 'format | the grammar and the index | A';
const API = 'api | keeps the snapshots | B';
const WEB = 'web | marks the rows | C';
const CLI = 'cli | names the places | D';
const inStep = (...blocks: readonly string[]): string =>
  `## Work\n\n${blocks.join('\n\n')}`;
const ROWS = version(inStep('Text.', table(FORMAT, API, WEB, CLI)));

describe('anchors on table rows (add-rows-and-diagram-parts D7)', () => {
  const placeRow = (n: number, ...rows: readonly string[]): Placement =>
    place(`walk:work/2~r${n}`, ROWS, version(inStep('Text.', table(...rows))));
  const at = (n: number): string => `walk:work/2~r${n}`;

  it.each<[string, number, readonly string[], Placement]>([
    [
      'nothing changed',
      3,
      [FORMAT, API, WEB, CLI],
      { result: 'same', target: at(3) },
    ],
    [
      'one inserted above',
      3,
      ['skill | teaches it | E', FORMAT, API, WEB, CLI],
      { result: 'moved', target: at(4) },
    ],
    [
      'one inserted below',
      3,
      [FORMAT, API, WEB, 'skill | teaches it | E', CLI],
      { result: 'same', target: at(3) },
    ],
    [
      'reordered',
      4,
      [CLI, FORMAT, API, WEB],
      { result: 'moved', target: at(1) },
    ],
    [
      'reworded',
      2,
      [FORMAT, 'server | keeps the old snapshots | B', WEB, CLI],
      { result: 'changed', target: at(2) },
    ],
    [
      'every cell but the first rewritten, and moved',
      2,
      [FORMAT, WEB, CLI, 'api | nothing at all to do | Q'],
      { result: 'changed', target: at(4) },
    ],
    [
      'every cell rewritten, neighbours as before',
      2,
      [FORMAT, 'server | nothing at all | Q', WEB, CLI],
      { result: 'changed', target: at(2) },
    ],
    ['deleted', 2, [FORMAT, WEB, CLI], { result: 'outdated' }],
    [
      'deleted, and the next one rewritten',
      2,
      [FORMAT, 'web | other words now | E', CLI],
      { result: 'outdated' },
    ],
    [
      'deleted, and a similar one reworded: it is that one, not this one',
      2,
      [FORMAT, 'web | marks the snapshots | C', CLI],
      { result: 'outdated' },
    ],
    [
      'deleted among new ones',
      2,
      [FORMAT, 'one | thing | X', 'two | things | Y', WEB, CLI],
      { result: 'outdated' },
    ],
  ])('%s', (_, n, rows, expected) => {
    expect(placeRow(n, ...rows)).toEqual(expected);
  });

  it('tells rows with the same first cell apart', () => {
    const from = version(table('x | one | 1', 'x | two | 2'));
    const to = version(table('y | new | 0', 'x | one | 1', 'x | two | 2'));
    expect(place('walk:intro/1~r2', from, to)).toEqual({
      result: 'moved',
      target: 'walk:intro/1~r3',
    });
  });

  it('follows its table to another place in the step', () => {
    const to = version(inStep('New.', 'Text.', table(API, FORMAT, WEB, CLI)));
    expect(place('walk:work/2~r1', ROWS, to)).toMatchObject({
      target: 'walk:work/3~r2',
    });
  });

  it('finds the only table when the block changed its number and most of its rows', () => {
    const to = version(
      inStep('Text.', 'New.', table('one | a b c d e | f', WEB, 'two | g | h')),
    );
    expect(place('walk:work/2~r3', ROWS, to)).toEqual({
      result: 'moved',
      target: 'walk:work/3~r2',
    });
  });

  it('follows a row into another table of the step, renamed too', () => {
    const to = version(
      `## Work split\n\n${table(FORMAT, WEB)}\n\nLater:\n\n${table(API, CLI)}`,
    );
    expect(place('walk:work/2~r2', ROWS, to)).toEqual({
      result: 'moved',
      target: 'walk:work-split/3~r1',
    });
  });

  it('does not take an equal row that was in another table before', () => {
    const from = version(inStep(table(FORMAT, API), 'Text.', table(API, CLI)));
    const to = version(inStep(table(FORMAT), 'Text.', table(API, CLI)));
    expect(place('walk:work/1~r2', from, to)).toEqual({ result: 'outdated' });
  });

  it('follows a row of a design section into another section', () => {
    const design = (context: string, more: string): string =>
      `# Design\n\n## Context\n\n${context}\n\n## More\n\n${more}\n`;
    const from = version('Text.', design(table(FORMAT, API), 'Text.'));
    const to = version('Text.', design(table(FORMAT), table(WEB, API)));
    expect(place('openspec:design#context~r2', from, to)).toEqual({
      result: 'moved',
      target: 'openspec:design#more~r2',
    });
  });

  it('is outdated when the only row is fully rewritten: no neighbour says it is that one', () => {
    expect(
      place(
        'walk:intro/1~r1',
        version(table('a | b c | d')),
        version(table('x | y z | w')),
      ),
    ).toEqual({ result: 'outdated' });
  });

  it('is outdated when the table is gone', () => {
    expect(
      place('walk:work/2~r3', ROWS, version(inStep('Text.', 'No table.'))),
    ).toEqual({ result: 'outdated' });
  });
});

const sequence = (...lines: readonly string[]): string =>
  ['```mermaid', 'sequenceDiagram', ...lines, '```'].join('\n');
const HEAD = ['participant P as login page', 'participant A as API'];
const TALK = [
  'P->>A: ask',
  'A-->>P: 404',
  'P->>A: ask',
  'A-->>P: 404',
  'P->>P: draw it',
];

describe('anchors on messages and notes (add-rows-and-diagram-parts D7, D8)', () => {
  const FROM = version(inStep('Text.', sequence(...HEAD, ...TALK)));
  const placeMessage = (n: number, ...lines: readonly string[]): Placement =>
    place(
      `walk:work/2~m${n}`,
      FROM,
      version(inStep('Text.', sequence(...lines))),
    );
  const at = (n: number): string => `walk:work/2~m${n}`;

  it.each<[string, number, readonly string[], Placement]>([
    [
      'nothing changed',
      4,
      [...HEAD, ...TALK],
      { result: 'same', target: at(4) },
    ],
    [
      'the second of two equal ones, one inserted at the top',
      4,
      [...HEAD, 'P->>A: hello', ...TALK],
      { result: 'moved', target: at(5) },
    ],
    [
      'the second of two equal ones, the first deleted',
      4,
      [...HEAD, 'P->>A: ask', 'P->>A: ask', 'A-->>P: 404', 'P->>P: draw it'],
      { result: 'moved', target: at(3) },
    ],
    [
      'reordered',
      5,
      [...HEAD, 'P->>P: draw it', ...TALK.slice(0, 4)],
      { result: 'moved', target: at(1) },
    ],
    [
      'reworded',
      5,
      [...HEAD, ...TALK.slice(0, 4), 'P->>P: draw it again'],
      { result: 'changed', target: at(5) },
    ],
    [
      'fully reworded between the same neighbours',
      2,
      [...HEAD, 'P->>A: ask', 'A-->>P: not found', ...TALK.slice(2)],
      { result: 'changed', target: at(2) },
    ],
    [
      'fully reworded as the last one',
      5,
      [...HEAD, ...TALK.slice(0, 4), 'P->>P: show the answer'],
      { result: 'changed', target: at(5) },
    ],
    [
      'fully reworded, and one inserted above',
      2,
      [...HEAD, 'P->>A: hello', 'P->>A: ask', 'A-->>P: no', ...TALK.slice(2)],
      { result: 'changed', target: at(3) },
    ],
    [
      'fully reworded beside a new one: nothing tells which it is',
      2,
      [
        ...HEAD,
        'P->>A: ask',
        'A-->>P: wait',
        'A-->>P: not found',
        ...TALK.slice(2),
      ],
      { result: 'outdated' },
    ],
    [
      'replaced by a message between other participants',
      5,
      [...HEAD, ...TALK.slice(0, 4), 'A->>S: store'],
      { result: 'outdated' },
    ],
    [
      'sent to another participant',
      5,
      [...HEAD, ...TALK.slice(0, 4), 'P->>B: draw it'],
      { result: 'changed', target: at(5) },
    ],
    [
      'turned round',
      1,
      [...HEAD, 'A->>P: ask', ...TALK.slice(1)],
      { result: 'changed', target: at(1) },
    ],
    ['deleted', 5, [...HEAD, ...TALK.slice(0, 4)], { result: 'outdated' }],
    [
      'a participant with another name',
      2,
      ['participant P as browser', 'participant A as API', ...TALK],
      { result: 'same', target: at(2) },
    ],
    [
      'a participant with another id',
      5,
      [
        'participant Page as login page',
        'participant A as API',
        ...TALK.map((line) => line.replace(/\bP\b/g, 'Page')),
      ],
      { result: 'same', target: at(5) },
    ],
  ])('%s', (_, n, lines, expected) => {
    expect(placeMessage(n, ...lines)).toEqual(expected);
  });

  it('is changed when the quoted words are gone: the name of a participant', () => {
    const to = version(
      inStep(
        'Text.',
        sequence('participant P as browser', HEAD[1] ?? '', ...TALK),
      ),
    );
    const quote = { exact: 'login page', prefix: '', suffix: ' → API' };
    expect(place('walk:work/2~m1', FROM, to, quote)).toEqual({
      result: 'changed',
      target: 'walk:work/2~m1',
    });
  });

  it('follows a note by its words and its participants', () => {
    const from = version(
      sequence('P->>A: x', 'Note over P: old', 'Note over A: kept'),
    );
    const to = version(
      sequence('Note over P: new', 'P->>A: x', 'Note over A: kept'),
    );
    expect(place('walk:intro/1~n2', from, to)).toEqual({
      result: 'same',
      target: 'walk:intro/1~n2',
    });
    expect(place('walk:intro/1~n1', from, to)).toEqual({
      result: 'changed',
      target: 'walk:intro/1~n1',
    });
  });

  it('is outdated when the diagram is no sequence diagram any more', () => {
    const to = version(
      inStep('Text.', '```mermaid\nflowchart LR\n  P --> A\n```'),
    );
    expect(place('walk:work/2~m1', FROM, to)).toEqual({ result: 'outdated' });
  });
});

describe('anchors on participants and other boxes (add-rows-and-diagram-parts D8)', () => {
  const FROM = version(inStep('Text.', sequence(...HEAD, ...TALK)));
  const placeBox = (...lines: readonly string[]): Placement =>
    place('walk:work/2/P', FROM, version(inStep('Text.', sequence(...lines))));

  it('is changed when it shows another name', () => {
    expect(
      placeBox('participant P as browser', 'participant A as API', ...TALK),
    ).toEqual({ result: 'changed', target: 'walk:work/2/P' });
  });

  it('is moved to the only new one with its name', () => {
    expect(
      placeBox(
        'participant Page as login page',
        ...TALK.map((line) => line.replace(/\bP\b/g, 'Page')),
      ),
    ).toEqual({ result: 'moved', target: 'walk:work/2/Page' });
  });

  it('is outdated when it is gone, also beside one that had its name before', () => {
    expect(placeBox('participant A as API', 'A->>A: x')).toEqual({
      result: 'outdated',
    });
    const twice = '```mermaid\nflowchart LR\n  a[API] --> b[API]\n```';
    const once = '```mermaid\nflowchart LR\n  b[API]\n```';
    expect(place('walk:intro/1/a', version(twice), version(once))).toEqual({
      result: 'outdated',
    });
  });

  it('stays in its own diagram when another one with the same id comes first', () => {
    const own = sequence(...HEAD, ...TALK);
    const other = sequence('participant P as login page', 'P->>X: other');
    expect(
      place(
        'walk:work/2/P',
        FROM,
        version(inStep('Text.', other, 'More text.', own)),
      ),
    ).toEqual({ result: 'moved', target: 'walk:work/4/P' });
  });

  it('writes an id with a space as one segment', () => {
    const er = (first: string): VersionSource =>
      version(
        `${first}\`\`\`mermaid\nerDiagram\n  "Delivery Address" ||--|| ORDER : of\n\`\`\``,
      );
    expect(
      place('walk:intro/1/Delivery%20Address', er(''), er('New.\n\n')),
    ).toEqual({ result: 'moved', target: 'walk:intro/2/Delivery%20Address' });
  });
});
