import { parseDeltaSpec, parseOpenSpecDoc, parseTasks } from './parse.js';

describe('OpenSpec parsing', () => {
  it('reads requirements by operation and their scenarios, slugged within their requirement', () => {
    const spec = parseDeltaSpec(
      'auth',
      [
        '## ADDED Requirements',
        '',
        '### Requirement: Größe & Grenzen prüfen',
        '',
        'Text.',
        '',
        '#### Scenario: Too big',
        '',
        '- **WHEN** x',
        '',
        '#### Scenario: Too big',
        '',
        '## MODIFIED Requirements',
        '',
        '### Requirement: Log in',
        '',
        '```md',
        '### Requirement: Not a heading',
        '```',
        '',
      ].join('\n'),
    );
    expect(
      spec.requirements.map((r) => [
        r.slug,
        r.operation,
        r.scenarios.map((s) => s.slug),
      ]),
    ).toEqual([
      ['grosse-grenzen-prufen', 'added', ['too-big', 'too-big-2']],
      ['log-in', 'modified', []],
    ]);
    expect(spec.requirements[0]?.scenarios[0]?.text).toBe(
      'Scenario: Too big\nWHEN x',
    );
  });

  it('gives design decisions their short anchor and places links by section', () => {
    const doc = parseOpenSpecDoc(
      'design',
      '# Design\n\n### D3 Our own tar\n\nSee [the step](walk:intro).\n',
    );
    expect(doc.sections.map((s) => [s.slug, s.shortAnchor])).toEqual([
      ['design', undefined],
      ['d3-our-own-tar', 'd3'],
    ]);
    expect(doc.links).toMatchObject([
      {
        destination: 'walk:intro',
        line: 5,
        place: 'openspec:design#d3',
        file: 'openspec/design.md',
      },
    ]);
  });

  it('reads tasks with their numbers', () => {
    expect(
      parseTasks(
        '## 2. Schemas\n\n- [ ] 2.3 `src/references`: the grammar\n- [x] 2.4. Done\n- not a task\n',
      ),
    ).toEqual([
      {
        number: '2.3',
        text: '`src/references`: the grammar',
        done: false,
        line: 3,
        items: [],
        rows: [],
      },
      {
        number: '2.4',
        text: 'Done',
        done: true,
        line: 4,
        items: [],
        rows: [],
      },
    ]);
  });
});

describe('items and options (add-list-items-and-quick-decisions)', () => {
  const ids = (options: readonly { readonly id: string }[] | undefined) =>
    options?.map((o) => o.id);

  it('gives a section the items of its own body and counts on through two lists', () => {
    const doc = parseOpenSpecDoc(
      'proposal',
      [
        '- before the first heading',
        '',
        '# P',
        '',
        '## What Changes',
        '',
        '- one',
        '- two',
        '- three',
        '',
        'A paragraph.',
        '',
        '* four',
        '* five',
        '',
        '### Sub',
        '',
        '- sub item',
        '',
      ].join('\n'),
    );
    expect(doc.items.map((i) => i.text)).toEqual(['before the first heading']);
    const [title, changes, sub] = doc.sections;
    expect(title?.items).toEqual([]);
    expect(changes?.items.map((i) => [i.path, i.text, i.line])).toEqual([
      [[1], 'one', 7],
      [[2], 'two', 8],
      [[3], 'three', 9],
      [[4], 'four', 13],
      [[5], 'five', 14],
    ]);
    expect(sub?.items.map((i) => i.text)).toEqual(['sub item']);
  });

  it('gives an open question its options, and its text is the question alone', () => {
    const doc = parseOpenSpecDoc(
      'design',
      [
        '# D',
        '',
        '## Open Questions',
        '',
        '- Should `publish` refuse a bundle without a walkthrough?',
        '  - ( ) Yes, refuse it',
        '  - (*) No, warn only',
        '',
        '### D3 Where the cache lives',
        '',
        'In memory or on disk.',
        '',
        '- ( ) In memory',
        '- ( ) On disk',
        '',
      ].join('\n'),
    );
    const question = doc.sections[1]?.items[0];
    expect(question?.text).toBe(
      'Should publish refuse a bundle without a walkthrough?',
    );
    expect(question?.options).toEqual([
      { id: 'yes-refuse-it', label: 'Yes, refuse it' },
      { id: 'no-warn-only', label: 'No, warn only', recommended: true },
    ]);
    expect(doc.sections[1]?.text).not.toContain('refuse it');
    expect(ids(doc.sections[2]?.options)).toEqual(['in-memory', 'on-disk']);
    expect(doc.sections[2]?.items).toEqual([]);
    expect(doc.optionIssues).toEqual([]);
  });

  it('gives a task the items nested under it, and a section skips task lines', () => {
    const source =
      '## 1. Format\n\n- [ ] 1.1 Grammar\n  - parse\n  - format\n- a note\n';
    expect(parseTasks(source)[0]?.items.map((i) => i.text)).toEqual([
      'parse',
      'format',
    ]);
    expect(
      parseOpenSpecDoc('tasks', source).sections[0]?.items.map((i) => i.text),
    ).toEqual(['a note']);
  });

  it('gives a requirement its own items and a scenario its steps, never options', () => {
    const spec = parseDeltaSpec(
      'greeting',
      [
        '## ADDED Requirements',
        '',
        '### Requirement: Greet by name',
        '',
        '- first',
        '- second',
        '  - ( ) Yes',
        '  - ( ) No',
        '',
        '#### Scenario: No name',
        '',
        '- **WHEN** `hello` runs',
        '- **THEN** it prints',
        '- **AND** it exits',
        '',
        '#### Scenario: Asked',
        '',
        '- ( ) A',
        '- ( ) B',
        '',
      ].join('\n'),
    );
    const requirement = spec.requirements[0];
    expect(requirement?.items.map((i) => i.text)).toEqual(['first', 'second']);
    expect(ids(requirement?.items[1]?.options)).toEqual(['yes', 'no']);
    expect(requirement?.scenarios[0]?.items[2]?.text).toBe('AND it exits');
    expect(spec.optionIssues.map((i) => [i.code, i.line])).toEqual([
      ['option-list-orphan', 18],
    ]);
  });
});
