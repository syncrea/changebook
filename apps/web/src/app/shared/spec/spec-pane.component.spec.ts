import { TestBed } from '@angular/core/testing';
import { parseTarget, type VersionIndex } from '@changebook/format';

import { NO_FILES } from '../../data/file-parts.store';
import { SpecPaneComponent, specPaneBody } from './spec-pane.component';
import { exampleIndex, richIndex } from './spec-fixture.spec-support';

const show = async (index: VersionIndex, reference: string) => {
  const fixture = TestBed.createComponent(SpecPaneComponent);
  const parsed = parseTarget(reference);
  if (!parsed.ok) throw new Error(reference);
  fixture.componentRef.setInput('reference', reference);
  fixture.componentRef.setInput('parsed', parsed.value);
  fixture.componentRef.setInput('index', index);
  fixture.componentRef.setInput('files', NO_FILES);
  fixture.componentRef.setInput('bundleId', 'hello-name');
  fixture.componentRef.setInput('version', 1);
  fixture.componentRef.setInput('threads', []);
  const opened: string[] = [];
  fixture.componentInstance.openReference.subscribe((o) => opened.push(o.ref));
  await fixture.whenStable();
  return { element: fixture.nativeElement as HTMLElement, opened };
};

describe('the spec pane (D3, D7)', () => {
  it('shows the design decision a reference names', async () => {
    const { element } = await show(exampleIndex(), 'openspec:design#d1');
    const section = element.querySelector(
      '[data-cb-target="openspec:design#d1"]',
    );
    expect(section?.textContent).toContain('A missing value falls back');
    expect(section?.textContent).toContain('greets the world');
    expect(element.textContent).not.toContain('Design: greet');
  });

  it('shows a requirement with its scenarios, the referenced one lit', async () => {
    const { element } = await show(
      exampleIndex(),
      'spec:greeting#greet-by-name/no-name',
    );
    expect(
      element.querySelector('[data-cb-target="spec:greeting#greet-by-name"]')
        ?.textContent,
    ).toContain('Greet by name');
    const lit = element.querySelector(
      '[data-cb-target="spec:greeting#greet-by-name/no-name"]',
    );
    expect(lit?.className).toContain('bg-mark-line');
    expect(lit?.querySelector('dt')?.textContent?.trim()).toBe('WHEN');
    expect(
      element.querySelector(
        '[data-cb-target="spec:greeting#greet-by-name/a-name"]',
      )?.className,
    ).not.toContain('bg-mark-line');
  });

  it.each([
    ['openspec:design#open-questions~1', 'Open Questions'],
    ['spec:greeting#greet-by-name/no-name~2', 'Greet by name'],
  ])('shows where %s is, and marks it', async (reference, around) => {
    const { element } = await show(exampleIndex(), reference);
    expect(element.textContent).toContain(around);
    const marked = [...element.querySelectorAll('.cb-active')];
    expect(marked.map((el) => el.getAttribute('data-cb-target'))).toEqual([
      reference,
    ]);
    expect(specPaneBody(exampleIndex(), `${reference}9`).kind).toBe('missing');
  });

  it('opens a reference inside a requirement', async () => {
    const { element, opened } = await show(
      richIndex(),
      'spec:greeting#greet-by-name',
    );
    const chip = element.querySelector<HTMLElement>('a[data-ref]');
    chip?.click();
    expect(opened).toEqual(['openspec:design#d1']);
  });

  it('shows a task in its group, and says when a reference does not resolve', () => {
    const index = richIndex();
    const body = specPaneBody(index, 'openspec:tasks#1.2');
    expect(body.kind === 'sections' && body.sections.map((s) => s.ref)).toEqual(
      ['openspec:tasks#1-the-option'],
    );
    expect(specPaneBody(index, 'spec:greeting#nope').kind).toBe('missing');
    expect(
      specPaneBody(index, 'spec:greeting').kind === 'requirements' &&
        specPaneBody(index, 'spec:greeting'),
    ).toMatchObject({ requirements: { length: 3 } });
  });
});
