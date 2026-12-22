import { TestBed } from '@angular/core/testing';
import { parseWalkthrough } from '@changebook/format';
import { ROW_FIXTURE } from '@changebook/format/testing/rows';

import { WalkBlockComponent } from './walk-block.component';

describe('the table rows of a walkthrough block (add-rows-and-diagram-parts D2)', () => {
  it.each(ROW_FIXTURE.filter((c) => !c.tasks))(
    'numbers them within each block as the format does ("$name")',
    async ({ markdown }) => {
      const blocks =
        parseWalkthrough(`# T\n\n## S\n\n${markdown}`).steps.find(
          (s) => s.slug === 's',
        )?.blocks ?? [];
      expect(blocks.some((b) => b.rows.length > 0)).toBe(true);
      for (const block of blocks) {
        const target = `walk:s/${block.n}`;
        const host = TestBed.createComponent(WalkBlockComponent);
        host.componentRef.setInput('block', {
          target,
          label: 'Block',
          kind: block.kind,
          raw: block.raw,
          links: {},
        });
        await host.whenStable();
        const element = host.nativeElement as HTMLElement;
        expect(
          [...element.querySelectorAll('tr[data-cb-target]')].map((tr) => [
            tr.getAttribute('data-cb-target'),
            tr.firstElementChild?.textContent?.trim(),
          ]),
        ).toEqual(block.rows.map((r) => [`${target}~r${r.n}`, r.name]));
        expect(
          element
            .querySelector('thead tr')
            ?.closest('[data-cb-target]')
            ?.getAttribute('data-cb-target') ?? target,
        ).toMatch(/^walk:s\/\d+(~\d+(\.\d+)*)?$/);
      }
    },
  );
});
