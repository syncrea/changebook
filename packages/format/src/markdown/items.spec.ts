import { ITEM_FIXTURE } from '../testing/items-fixture.js';
import { flatItems, itemAt, listItems, optionList } from './items.js';
import { lexLines } from './lex.js';

describe('listItems on the shared fixture', () => {
  it.each(ITEM_FIXTURE.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const found = listItems(c.markdown, { tasks: c.tasks });
    expect(
      flatItems(found.items).map((item) => ({
        path: item.path.join('.'),
        text: item.text,
        ...(item.options === undefined
          ? {}
          : { options: item.options.map((o) => o.id) }),
        ...(item.options?.some((o) => o.recommended === true)
          ? {
              recommended: item.options.find((o) => o.recommended === true)?.id,
            }
          : {}),
      })),
    ).toEqual(c.items);
    expect(found.options?.map((o) => o.id)).toEqual(c.options);
    expect(found.issues).toEqual([]);
    if (c.taskItems !== undefined)
      expect(
        Object.fromEntries(
          found.tasks.map((t) => [
            t.number,
            flatItems(t.items).map((i) => i.path.join('.')),
          ]),
        ),
      ).toEqual(c.taskItems);
  });
});

describe('listItems', () => {
  it('gives items their file lines', () => {
    const found = listItems('Text\n\n- a\n- b\n  - c\n', { line: 10 });
    expect(flatItems(found.items).map((i) => i.line)).toEqual([12, 13, 14]);
  });

  it('finds an item by its path', () => {
    const { items } = listItems('- a\n- b\n  - c\n');
    expect(itemAt(items, [2, 1])?.text).toBe('c');
    expect(itemAt(items, [3])).toBeUndefined();
  });

  it('reads an escaped (\\*) as recommended, as Prettier writes it', () => {
    const { items } = listItems('- Q?\n  - ( ) A\n  - (\\*) B\n');
    expect(items[0]?.options).toEqual([
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B', recommended: true },
    ]);
  });

  it('calls an option list in a scenario an orphan', () => {
    const found = listItems('- ( ) A\n- ( ) B\n', { options: false });
    expect(found.options).toBeUndefined();
    expect(found.issues.map((i) => i.code)).toEqual(['option-list-orphan']);
  });

  it('reports a second option list for the same question', () => {
    const found = listItems('- ( ) A\n- ( ) B\n\nText\n\n* ( ) C\n* ( ) D\n');
    expect(found.options?.map((o) => o.id)).toEqual(['a', 'b']);
    expect(found.issues.map((i) => [i.code, i.line])).toEqual([
      ['option-list-twice', 6],
    ]);
  });

  it('numbers a half-option list as items and reports it', () => {
    const found = listItems('- ( ) In memory\n- On disk, see D3\n');
    expect(found.items).toHaveLength(2);
    expect(found.issues.map((i) => i.code)).toEqual(['option-list-mixed']);
  });

  it('leaves \\( ) as a literal list item', () => {
    const found = listItems('- \\( ) not an option\n- \\( ) nor this\n');
    expect(found.items).toHaveLength(2);
    expect(found.options).toBeUndefined();
  });
});

describe('optionList', () => {
  const codes = (markdown: string): readonly string[] => {
    const [first] = lexLines(markdown);
    return (
      optionList(first?.token ?? lexLines('x')[0]!.token)?.issues.map(
        (i) => i.code,
      ) ?? ['none']
    );
  };

  it('is undefined for an ordinary list', () => {
    expect(codes('- a\n- b\n')).toEqual(['none']);
  });

  it.each([
    ['- ( ) Yes\n', 'option-count'],
    [
      Array.from({ length: 7 }, (_, i) => `- ( ) Option ${i}`).join('\n'),
      'option-count',
    ],
    ['- ( ) Yes\n- ( ) yes\n', 'option-duplicate'],
    ['- ( )\n- ( ) B\n', 'option-text'],
    [`- ( ) ${'x'.repeat(81)}\n- ( ) B\n`, 'option-text'],
    ['- ( ) See [D3](openspec:design#d3)\n- ( ) B\n', 'option-text'],
    ['- ( ) A\n  - nested\n- ( ) B\n', 'option-text'],
    ['- (x) A\n- ( ) B\n', 'option-marked'],
    ['- (*) In memory\n- (*) On disk\n', 'option-recommended'],
  ])('%j reports %s', (markdown, code) => {
    expect(codes(markdown)).toContain(code);
  });

  it('answers ids, labels and the recommendation', () => {
    const [first] = lexLines('- ( ) Yes, refuse it\n- (*) No, warn only\n');
    expect(optionList(first!.token)).toEqual({
      options: [
        { id: 'yes-refuse-it', label: 'Yes, refuse it' },
        { id: 'no-warn-only', label: 'No, warn only', recommended: true },
      ],
      issues: [],
    });
  });
});
