import { TestBed } from '@angular/core/testing';
import { flatItems, parseDeltaSpec } from '@changebook/format';

import { capabilityView } from './openspec-view';
import { RequirementCardComponent } from './requirement-card.component';

/** The item targets of a scenario as the web shows them (reference and words), and as the format counts them. */
const show = async (body: string) => {
  const spec = parseDeltaSpec(
    'auth',
    `## ADDED Requirements\n\n### Requirement: Log in\n\nIt SHALL.\n\n#### Scenario: S\n\n${body}\n`,
  );
  const host = TestBed.createComponent(RequirementCardComponent);
  host.componentRef.setInput(
    'requirement',
    capabilityView(spec).requirements[0],
  );
  host.componentRef.setInput('options', {});
  await host.whenStable();
  const element = host.nativeElement as HTMLElement;
  const shown = [...element.querySelectorAll('[data-cb-target*="~"]')].map(
    (el) => {
      const words = el.cloneNode(true) as Element;
      for (const list of words.querySelectorAll('ul, ol')) list.remove();
      return `${el.getAttribute('data-cb-target')?.split('~')[1]} ${words.textContent?.replace(/\s+/g, ' ').trim()}`;
    },
  );
  const items = spec.requirements[0]?.scenarios[0]?.items ?? [];
  const wanted = flatItems(items).map(
    (item) => `${item.path.join('.')} ${item.text.split('\n')[0]?.trim()}`,
  );
  return { shown: shown.sort(), wanted: wanted.sort() };
};

describe('the items of a scenario have the numbers of the format (add-list-items-and-quick-decisions D2)', () => {
  it.each([
    [
      'nested under a step, with items of their own',
      '- **WHEN** x\n  - first\n    - deeper\n  - second\n- **THEN** y\n  - third',
      6,
    ],
    [
      'between and after the steps',
      '- **WHEN** x\n- between\n  - nested\n- **THEN** y\n\nWords.\n\n- after',
      5,
    ],
    ['only steps', '- **WHEN** x\n- **THEN** y', 2],
  ])('%s', async (_name, body, count) => {
    const { shown, wanted } = await show(body);
    expect(wanted).toHaveLength(count);
    expect(shown).toEqual(wanted);
  });

  it('marks no item where the web cuts the text otherwise than the format, rather than a wrong one', async () => {
    const { shown, wanted } = await show(
      '- outer\n  - **WHEN** x\n- **THEN** y',
    );
    expect(wanted).toHaveLength(3);
    expect(shown).toEqual([]);
  });
});
