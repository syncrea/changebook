import { TestBed } from '@angular/core/testing';
import {
  parseDeltaSpec,
  parseOpenSpecDoc,
  parseTasks,
  type TableRow,
} from '@changebook/format';
import { ROW_FIXTURE } from '@changebook/format/testing/rows';

import { DocSectionComponent } from './doc-section.component';
import { capabilityView, docView, scenarioSteps } from './openspec-view';
import { RequirementCardComponent } from './requirement-card.component';

/** The marked rows of a rendered part: their reference and cells. */
const rowsIn = (element: HTMLElement): readonly string[] =>
  [...element.querySelectorAll('tr[data-cb-target]')].map(
    (tr) =>
      `${tr.getAttribute('data-cb-target')} ${[...tr.children].map((td) => td.textContent?.trim()).join('|')}`,
  );

/** The rows the format has for a target, written the same way. */
const expected = (ref: string, rows: readonly TableRow[]): readonly string[] =>
  rows.map((r) => `${ref}~r${r.n} ${r.text.replaceAll('\t', '|')}`);

const table = (name: string, indent = ''): string =>
  `| a | b |\n| - | - |\n| ${name} 1 | x |\n| ${name} 2 | y |`.replace(
    /^/gm,
    indent,
  );

const showTasks = async (markdown: string) => {
  const doc = parseOpenSpecDoc('tasks', markdown);
  const shown: string[] = [];
  for (const section of docView(doc).sections) {
    const host = TestBed.createComponent(DocSectionComponent);
    host.componentRef.setInput('section', section);
    host.componentRef.setInput('options', {});
    await host.whenStable();
    shown.push(...rowsIn(host.nativeElement as HTMLElement));
  }
  const wanted = [
    ...expected('openspec:tasks', doc.rows),
    ...doc.sections.flatMap((s) =>
      expected(`openspec:tasks#${s.slug}`, s.rows),
    ),
    ...parseTasks(markdown).flatMap((t) =>
      expected(`openspec:tasks#${t.number}`, t.rows),
    ),
  ];
  return { shown, wanted };
};

const showSpec = async (markdown: string) => {
  const spec = parseDeltaSpec('auth', markdown);
  const requirement = capabilityView(spec).requirements[0];
  const parsed = spec.requirements[0];
  if (requirement === undefined || parsed === undefined)
    throw new Error('no requirement');
  const host = TestBed.createComponent(RequirementCardComponent);
  host.componentRef.setInput('requirement', requirement);
  host.componentRef.setInput('options', {});
  await host.whenStable();
  const wanted = [
    ...expected('spec:auth#log-in', parsed.rows),
    ...parsed.scenarios.flatMap((s) =>
      expected(`spec:auth#log-in/${s.slug}`, s.rows),
    ),
  ];
  return { shown: rowsIn(host.nativeElement as HTMLElement), wanted };
};

const REQUIREMENT = '## ADDED Requirements\n\n### Requirement: Log in\n\n';

describe('table rows of the OpenSpec change have the numbers of the format (add-rows-and-diagram-parts D2)', () => {
  const fixture = ROW_FIXTURE.find((c) => c.tasks);
  if (fixture === undefined) throw new Error('no fixture with tasks');

  it.each([
    ['the shared fixture, before the first heading', fixture.markdown, 4],
    ['the shared fixture in a section', `## 1. G\n\n${fixture.markdown}`, 4],
    [
      'tables before, under and after tasks',
      `## 1. G\n\n${table('before')}\n\n- [ ] 1.1 One\n\n${table('under', '  ')}\n\n- [ ] 1.2 Two\n\n${table('after')}\n\n${table('last')}\n`,
      8,
    ],
    [
      'a table right under the words of a task',
      `## 1. G\n\n${table('before')}\n\n- [ ] 1.1 One\n  goes on\n${table('under', '  ')}\n\n${table('after')}\n`,
      6,
    ],
  ])('%s', async (_name, markdown, count) => {
    const { shown, wanted } = await showTasks(markdown);
    expect(wanted).toHaveLength(count);
    expect([...shown].sort()).toEqual([...wanted].sort());
  });

  it('marks no row where the web cuts the text otherwise than the format, rather than a wrong one', async () => {
    // Marked reads a table without indentation right under a task as the task's; the web shows it after the task.
    const { shown, wanted } = await showTasks(
      `## 1. G\n\n${table('before')}\n\n- [ ] 1.1 One\n${table('lazy')}\n`,
    );
    expect(wanted).toHaveLength(4);
    for (const row of shown) expect(wanted).toContain(row);
  });

  it.each([
    [
      'a requirement and its scenario after the steps',
      `It SHALL.\n\n${table('own')}\n\n#### Scenario: S\n\n- **WHEN** x\n- **THEN** y\n  goes on\n\n${table('after')}\n`,
      4,
    ],
    [
      'tables under two steps and after them',
      `It SHALL.\n\n#### Scenario: S\n\n- **WHEN** x\n${table('when', '  ')}\n- **THEN** y\n  goes on\n\n${table('then', '    ')}\n\n${table('after')}\n`,
      6,
    ],
    [
      'a table before the steps',
      `It SHALL.\n\n#### Scenario: S\n\n${table('before')}\n\n- **WHEN** x\n\n  - nested\n\n${table('in', '    ')}\n`,
      4,
    ],
  ])('%s', async (_name, markdown, count) => {
    const { shown, wanted } = await showSpec(`${REQUIREMENT}${markdown}`);
    expect(wanted).toHaveLength(count);
    expect(shown).toEqual(wanted);
  });

  it('counts a row that a step swallows, and leaves rows under a deeper heading plain', async () => {
    const swallowed = await showSpec(
      `${REQUIREMENT}It SHALL.\n\n#### Scenario: S\n\n- **WHEN** x | b |\n  | - | - |\n  | swallowed | 1 |\n- **THEN** y\n\n${table('after')}\n`,
    );
    expect(swallowed.wanted).toHaveLength(3);
    expect(swallowed.shown).toEqual(swallowed.wanted.slice(1));
    const deeper = await showSpec(
      `${REQUIREMENT}${table('own')}\n\n#### Notes\n\n${table('deeper')}\n`,
    );
    expect(deeper.wanted).toHaveLength(2);
    expect(deeper.shown).toEqual(deeper.wanted);
  });

  it('joins the continuation of every step, also after a table', () => {
    const { steps } = scenarioSteps(
      `- **WHEN** x\n\n${table('a', '  ')}\n- **THEN** y\n  goes on`,
    );
    expect(steps.map((s) => s.text)).toEqual(['x', 'y goes on']);
  });
});
