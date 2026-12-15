import { TestBed } from '@angular/core/testing';
import { parseOpenSpecDoc } from '@changebook/format';
import { ITEM_FIXTURE } from '@changebook/format/testing/items';

import { DocSectionComponent } from './doc-section.component';
import { docView } from './openspec-view';

describe('a section of tasks.md with items (add-list-items-and-quick-decisions D2, D6)', () => {
  const fixture = ITEM_FIXTURE.find((c) => c.tasks);
  if (fixture === undefined) throw new Error('no fixture with tasks');

  it(`numbers items around the task rows and under each task as the format does ("${fixture.name}")`, async () => {
    const view = docView(parseOpenSpecDoc('tasks', fixture.markdown));
    const section = view.sections.find((s) => s.heading !== '');
    if (section === undefined) throw new Error('no section');
    const host = TestBed.createComponent(DocSectionComponent);
    host.componentRef.setInput('section', section);
    host.componentRef.setInput('options', {});
    await host.whenStable();
    const refs = [
      ...(host.nativeElement as HTMLElement).querySelectorAll(
        '[data-cb-target]',
      ),
    ].map((e) => e.getAttribute('data-cb-target'));
    const expected = [
      section.ref,
      ...Object.entries(fixture.taskItems ?? {}).flatMap(([task, paths]) => [
        `openspec:tasks#${task}`,
        ...paths.map((path) => `openspec:tasks#${task}~${path}`),
      ]),
      ...fixture.items.map((item) => `${section.ref}~${item.path}`),
    ];
    expect(refs).toEqual(expected);
  });
});
