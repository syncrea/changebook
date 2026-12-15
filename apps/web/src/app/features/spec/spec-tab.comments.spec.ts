import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { provideMockApi } from '../../data/mock/mock-api';
import { ReferenceService } from '../../data/reference.service';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { CommentLayerComponent } from '../../shared/comments/comment-layer.component';
import { SpecTabComponent } from './spec-tab.component';

@Component({
  selector: 'app-host',
  imports: [SpecTabComponent, CommentLayerComponent],
  template: `<app-spec-tab /><app-comment-layer />`,
})
class HostComponent {}

/** The Spec tab of hello-name v2 at `at`, with the comment layer over it, in comment mode. */
const setUp = async (at: string) => {
  TestBed.configureTestingModule({
    providers: [
      ChangeStore,
      VersionStore,
      ThreadsStore,
      CommentModeStore,
      provideRouter([{ path: '**', children: [] }]),
      ...provideMockApi({ signedIn: true }),
    ],
  });
  await TestBed.inject(Router).navigateByUrl(
    `/c/hello-name/v/2?tab=spec&at=${encodeURIComponent(at)}`,
  );
  const fixture = TestBed.createComponent(HostComponent);
  document.body.append(fixture.nativeElement as HTMLElement);
  await TestBed.inject(ChangeStore).open('hello-name');
  await TestBed.inject(VersionStore).open('hello-name', 2);
  await TestBed.inject(ThreadsStore).load('hello-name', 2);
  const settle = async (): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  await settle();
  TestBed.inject(CommentModeStore).set(true);
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  return {
    settle,
    target: (ref: string) =>
      [...root.querySelectorAll<HTMLElement>('[data-cb-target]')].find(
        (e) => e.getAttribute('data-cb-target') === ref,
      ),
    targets: (selector: string) =>
      [...root.querySelectorAll(`${selector}[data-cb-target]`)].map((e) =>
        e.getAttribute('data-cb-target'),
      ),
    composer: () => document.querySelector('app-composer'),
  };
};

const click = (element: Element): void => {
  element.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true }),
  );
};

describe('the Spec tab in comment mode (D9)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('comments on a requirement', async () => {
    const { target, targets, composer, settle } = await setUp('spec:greeting');
    expect(targets('article')).toContain('spec:greeting#greet-by-name');
    const requirement = target('spec:greeting#greet-by-name');
    expect(requirement?.getAttribute('tabindex')).toBe('0');
    click(requirement?.querySelector('h3') ?? requirement!);
    await settle();
    expect(composer()?.textContent).toContain('Greet by name');
    expect(requirement?.hasAttribute('data-cb-picked')).toBe(true);
  });

  it('comments on a scenario, not on the requirement around it', async () => {
    const { target, composer, settle } = await setUp('spec:greeting');
    const scenario = document.querySelector<HTMLElement>(
      '[data-cb-target^="spec:greeting#greet-by-name/"]',
    );
    expect(scenario).not.toBeNull();
    click(scenario!.querySelector('h4') ?? scenario!);
    await settle();
    expect(composer()).not.toBeNull();
    expect(scenario!.hasAttribute('data-cb-picked')).toBe(true);
    expect(
      target('spec:greeting#greet-by-name')?.hasAttribute('data-cb-picked'),
    ).toBe(false);
  });

  it('comments on a design decision, and a chip in it does not open the pane', async () => {
    const { target, composer, settle } = await setUp('openspec:design');
    const decision = target('openspec:design#d1');
    expect(decision).not.toBeNull();
    const open = vi.spyOn(TestBed.inject(ReferenceService), 'open');
    const chip = decision?.querySelector('a[data-ref]');
    click(chip ?? decision!);
    await settle();
    expect(open).not.toHaveBeenCalled();
    expect(composer()).not.toBeNull();
    expect(decision?.hasAttribute('data-cb-picked')).toBe(true);
  });

  it('comments on a task', async () => {
    const { targets, target, composer, settle } = await setUp('openspec:tasks');
    const tasks = targets('li');
    expect(tasks.length).toBeGreaterThan(0);
    const task = target(tasks[0] as string);
    click(task!);
    await settle();
    expect(composer()).not.toBeNull();
    expect(task?.hasAttribute('data-cb-picked')).toBe(true);
  });

  it('comments on a step of a scenario as its item (D6)', async () => {
    const { target, composer, settle } = await setUp('spec:greeting');
    const step = target('spec:greeting#greet-by-name/a-name~2');
    expect(step).toBeDefined();
    click(step!.querySelector('dd') ?? step!);
    await settle();
    expect(composer()?.textContent).toContain("Step 2 · Scenario 'A name'");
    expect(step?.hasAttribute('data-cb-picked')).toBe(true);
  });

  it('comments on the first open question (the spec scenario "The third open question", in the example)', async () => {
    const { target, composer, settle } = await setUp('openspec:design');
    const item = target('openspec:design#open-questions~1');
    expect(item?.tagName).toBe('LI');
    click(item!);
    await settle();
    expect(composer()?.textContent).toContain('Item 1 · Open Questions');
    expect(item?.hasAttribute('data-cb-picked')).toBe(true);
  });
});
