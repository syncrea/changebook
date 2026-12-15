import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { VersionIndex } from '@changebook/format';

import { ReferenceService } from '../../data/reference.service';
import { VersionStore } from '../../data/version.store';
import {
  exampleIndex,
  richIndex,
} from '../../shared/spec/spec-fixture.spec-support';
import { SpecTabComponent } from './spec-tab.component';

const open = async (index: VersionIndex, url: string) => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      {
        provide: VersionStore,
        useValue: {
          index: signal(index),
          id: signal('hello-name'),
          number: signal(1),
        },
      },
    ],
  });
  await TestBed.inject(Router).navigateByUrl(url);
  const fixture = TestBed.createComponent(SpecTabComponent);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const list = () =>
    [...element.querySelectorAll('nav button')].map((b) =>
      b.textContent?.replace(/\s+/g, ' ').trim(),
    );
  return { fixture, element, list };
};

describe('the Spec tab (D7)', () => {
  it('lists the documents and capabilities and shows the proposal first', async () => {
    const { element, list } = await open(exampleIndex(), '/c/x?tab=spec');
    expect(list()).toEqual(['Proposal', 'Design', 'Tasks2/2', 'greeting1']);
    expect(
      element.querySelector('[aria-current="page"]')?.textContent,
    ).toContain('Proposal');
    expect(
      element.querySelector('[data-cb-target="openspec:proposal#why"]'),
    ).not.toBeNull();
  });

  it('shows a design decision with the walkthrough step that links it', async () => {
    const { element } = await open(
      exampleIndex(),
      '/c/x?tab=spec&at=openspec:design%23d1',
    );
    const decision = element.querySelector(
      '[data-cb-target="openspec:design#d1"]',
    );
    expect(decision?.textContent).toContain('A missing value falls back');
    expect(decision?.querySelector('#d1')).not.toBeNull();
    const backlink = decision?.querySelector<HTMLButtonElement>(
      'app-spec-backlinks button',
    );
    expect(backlink?.textContent).toContain(
      'Then the command line passes it on',
    );
    const refs = TestBed.inject(ReferenceService);
    const reveal = vi.spyOn(refs, 'reveal');
    backlink?.click();
    expect(reveal).toHaveBeenCalledWith(expect.stringMatching(/^walk:/));
  });

  it('shows requirements as cards with their operation, scenarios and targets', async () => {
    const { element } = await open(
      richIndex(),
      '/c/x?tab=spec&at=spec:greeting%23greet-by-name/a-name',
    );
    const cards = [...element.querySelectorAll('article[data-cb-target]')];
    expect(
      cards.map((c) => [
        c.getAttribute('data-cb-target'),
        c.querySelector('span')?.textContent?.trim(),
      ]),
    ).toEqual([
      ['spec:greeting#greet-by-name', 'Added'],
      ['spec:greeting#greet-the-world', 'Modified'],
      ['spec:greeting#shout', 'Removed'],
    ]);
    const scenario = element.querySelector(
      '[data-cb-target="spec:greeting#greet-by-name/a-name"]',
    );
    expect(
      [...(scenario?.querySelectorAll('dt') ?? [])].map((d) =>
        d.textContent?.trim(),
      ),
    ).toEqual(['WHEN', 'THEN', 'AND']);
  });

  it('shows tasks as a read-only checklist with their numbers', async () => {
    const { element } = await open(
      richIndex(),
      '/c/x?tab=spec&at=openspec:tasks',
    );
    const tasks = [...element.querySelectorAll('li[data-cb-target]')];
    expect(
      tasks.map((t) => [
        t.getAttribute('data-cb-target'),
        t.querySelector('[role="img"]')?.getAttribute('aria-label'),
      ]),
    ).toEqual([
      ['openspec:tasks#1.1', 'Done'],
      ['openspec:tasks#1.2', 'Open'],
      ['openspec:tasks#2.1', 'Open'],
    ]);
    expect(element.querySelector('input')).toBeNull();
  });

  it('opens a reference in a requirement in the pane', async () => {
    const { element } = await open(
      richIndex(),
      '/c/x?tab=spec&at=spec:greeting',
    );
    const refs = TestBed.inject(ReferenceService);
    const openRef = vi.spyOn(refs, 'open');
    element.querySelector<HTMLElement>('a[data-ref]')?.click();
    expect(openRef).toHaveBeenCalledWith(
      'openspec:design#d1',
      expect.any(MouseEvent),
    );
  });

  it('switches documents through the URL', async () => {
    const { fixture, element } = await open(exampleIndex(), '/c/x?tab=spec');
    [...element.querySelectorAll<HTMLButtonElement>('nav button')]
      .find((b) => b.textContent?.includes('greeting'))
      ?.click();
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('at=spec:greeting');
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('greeting');
  });
});
