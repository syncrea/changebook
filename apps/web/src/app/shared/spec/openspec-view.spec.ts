import {
  capabilityView,
  docView,
  entryOf,
  sectionRange,
  specEntries,
  taskSection,
  tasksOf,
} from './openspec-view';
import { exampleIndex, richIndex } from './spec-fixture.spec-support';

const openspecOf = (index = richIndex()) => {
  const openspec = index.openspec;
  if (openspec === undefined) throw new Error('no OpenSpec change');
  return openspec;
};

const docOf = (name: 'proposal' | 'design' | 'tasks', index = richIndex()) => {
  const doc = openspecOf(index).documents.find((d) => d.name === name);
  if (doc === undefined) throw new Error(`no ${name}`);
  return docView(doc);
};

describe('the OpenSpec change as the Spec tab shows it (D7)', () => {
  it('lists proposal, design, tasks, then each capability with counts', () => {
    expect(
      specEntries(openspecOf()).map((e) => [e.ref, e.label, e.count]),
    ).toEqual([
      ['openspec:proposal', 'Proposal', null],
      ['openspec:design', 'Design', null],
      ['openspec:tasks', 'Tasks', '1/3'],
      ['spec:greeting', 'greeting', '3'],
    ]);
  });

  it('finds the document a reference falls in', () => {
    expect(entryOf('spec:greeting#greet-by-name/a-name')).toBe('spec:greeting');
    expect(entryOf('openspec:design#d1')).toBe('openspec:design');
    expect(entryOf('patch:src/greet.ts')).toBeUndefined();
  });

  it('gives a design decision its short anchor as its reference', () => {
    const design = docOf('design', exampleIndex());
    expect(design.sections.map((s) => s.ref)).toEqual([
      'openspec:design#design-greet-someone-by-name',
      'openspec:design#decisions',
      'openspec:design#d1',
      'openspec:design#open-questions',
    ]);
    expect(sectionRange(design, 'decisions').map((s) => s.anchor)).toEqual([
      'decisions',
      'd1',
    ]);
  });

  it('reads tasks with their numbers, state and continuation lines, apart from the text around them', () => {
    const tasks = docOf('tasks');
    expect(tasks.sections[0]?.parts).toEqual([
      { kind: 'markdown', text: 'Needs the format first.' },
    ]);
    expect(tasksOf(tasks.sections)).toEqual([
      expect.objectContaining({ ref: 'openspec:tasks#1.1', done: true }),
      {
        ref: 'openspec:tasks#1.2',
        number: '1.2',
        text: '`main` reads `--name` and passes it on, also when it comes last.',
        done: false,
        nested: '',
      },
      expect.objectContaining({ ref: 'openspec:tasks#2.1', done: false }),
    ]);
    expect(taskSection(tasks, '2.1')?.ref).toBe('openspec:tasks#2-docs');
  });

  it('reads requirements with their operation, text and scenario steps', () => {
    const spec = openspecOf().specs[0];
    if (spec === undefined) throw new Error('no spec');
    const view = capabilityView(spec);
    expect(view.requirements.map((r) => [r.ref, r.operation])).toEqual([
      ['spec:greeting#greet-by-name', 'added'],
      ['spec:greeting#greet-the-world', 'modified'],
      ['spec:greeting#shout', 'removed'],
    ]);
    const [first] = view.requirements;
    expect(first?.body).toBe(
      '`hello --name <name>` SHALL greet that name; see [D1](openspec:design#d1).',
    );
    expect(first?.scenarios).toEqual([
      {
        ref: 'spec:greeting#greet-by-name/a-name',
        name: 'A name',
        steps: [
          { word: 'WHEN', text: '`hello --name Ada` runs in a terminal' },
          { word: 'THEN', text: 'it prints `Hello, Ada`' },
          { word: 'AND', text: 'exits with 0' },
        ],
        rest: '',
        paths: { steps: [[1], [2], [3]], rest: [] },
      },
    ]);
    expect(view.requirements[2]?.body).toBe('**Reason**: nobody used it.');
  });
});
