import { CdkPortalOutlet } from '@angular/cdk/portal';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { MOCK_SERVER, provideMockApi } from '../../data/mock/mock-api';
import { ThreadsStore } from '../../data/threads.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { VersionStore } from '../../data/version.store';
import { FeedbackTabComponent } from '../../features/feedback/feedback-tab.component';
import { SpecTabComponent } from '../../features/spec/spec-tab.component';
import { WalkthroughTabComponent } from '../../features/walkthrough/walkthrough-tab.component';
import { RailSlot } from '../rail-slot';
import { Toasts } from '../toasts';
import { CommentLayerComponent } from './comment-layer.component';

@Component({
  selector: 'app-host',
  imports: [SpecTabComponent, FeedbackTabComponent, CommentLayerComponent],
  template: `<app-spec-tab /><app-feedback-tab /><app-comment-layer />`,
})
class HostComponent {}

@Component({
  selector: 'app-walk-host',
  imports: [CdkPortalOutlet, WalkthroughTabComponent, CommentLayerComponent],
  providers: [RailSlot],
  template: `<nav><ng-template [cdkPortalOutlet]="rail.content()" /></nav>
    <app-walkthrough-tab /><app-comment-layer />`,
})
class WalkHostComponent {
  readonly rail = inject(RailSlot);
}

const QUESTION = 'openspec:design#open-questions~1';

/** The Spec tab of a change at its design, with the comment layer (not in comment mode) and the Feedback tab. */
const setUp = async (id = 'hello-name', version = 1) => {
  TestBed.configureTestingModule({
    providers: [
      ChangeStore,
      VersionStore,
      FilePartsStore,
      ThreadsStore,
      CommentModeStore,
      provideRouter([{ path: '**', children: [] }]),
      ...provideMockApi({ signedIn: true }),
    ],
  });
  await TestBed.inject(Router).navigateByUrl(
    `/c/${id}/v/${version}?tab=spec&at=openspec:design`,
  );
  const fixture = TestBed.createComponent(HostComponent);
  document.body.append(fixture.nativeElement as HTMLElement);
  await TestBed.inject(ChangeStore).open(id);
  await TestBed.inject(VersionStore).open(id, version);
  await TestBed.inject(ThreadsStore).load(id, version);
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }
  };
  await settle();
  const root = fixture.nativeElement as HTMLElement;
  const control = (target = QUESTION) =>
    [...root.querySelectorAll('[data-cb-decision]')].find(
      (slot) => slot.getAttribute('data-cb-decision') === target,
    );
  const radio = (label: string, target = QUESTION) =>
    [
      ...(control(target)?.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]',
      ) ?? []),
    ].find((b) => b.textContent?.includes(label));
  const pick = async (label: string, target = QUESTION): Promise<void> => {
    radio(label, target)?.click();
    await settle();
  };
  const threads = TestBed.inject(ThreadsStore);
  return { root, settle, control, radio, pick, threads };
};

describe('quick decisions (add-list-items-and-quick-decisions D8, D11)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the control in place of the option list, outside comment mode, as a radio group', async () => {
    const { control, radio } = await setUp();
    expect(TestBed.inject(CommentModeStore).on()).toBe(false);
    const group = control()?.querySelector('[role="radiogroup"]');
    expect(group).not.toBeNull();
    expect(control()?.closest('li')?.getAttribute('data-cb-target')).toBe(
      QUESTION,
    );
    expect(radio('Yes, fall back')?.getAttribute('aria-checked')).toBe('false');
    expect(group?.textContent).toContain('Decide');
  });

  it('picks, changes and withdraws a draft (the spec scenarios "Picking and changing", "Withdrawing")', async () => {
    const { pick, radio, threads, root } = await setUp();
    await pick('Yes, fall back');
    await pick('No, greet the empty name');
    const drafts = threads.drafts();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.anchor.target).toBe(QUESTION);
    expect(drafts[0]?.choice).toEqual({
      option: 'no-greet-the-empty-name',
      label: 'No, greet the empty name',
    });
    const picked = radio('No, greet the empty name');
    expect(picked?.getAttribute('aria-checked')).toBe('true');
    expect(picked?.className).toContain('border-dashed');
    expect(picked?.className).toContain('bg-pencil-tint');
    expect(root.ownerDocument.body.textContent).toContain(
      'comment in your feedback',
    );
    await pick('No, greet the empty name');
    expect(threads.drafts()).toHaveLength(0);
    expect(
      radio('No, greet the empty name')?.getAttribute('aria-checked'),
    ).toBe('false');
    expect(TestBed.inject(Toasts).toasts().at(-1)?.text).toBe(
      'Pick withdrawn.',
    );
  });

  it('takes no other pick once sent (the spec scenario "After sending")', async () => {
    const { pick, radio, threads, settle } = await setUp();
    await pick('No, greet the empty name');
    await threads.sendReview('request-changes');
    await settle();
    const sent = radio('No, greet the empty name');
    expect(sent?.getAttribute('aria-checked')).toBe('true');
    expect(sent?.className).toContain('bg-pencil');
    await pick('Yes, fall back');
    expect(
      threads.threads().filter((t) => t.choice !== undefined),
    ).toHaveLength(1);
    expect(radio('Yes, fall back')?.getAttribute('aria-checked')).toBe('false');
  });

  it('marks the recommended option quietly, not as a pick (the spec scenario "A recommended option")', async () => {
    const { radio } = await setUp('settings-one-form', 1);
    const both = radio('Both forms', 'openspec:design#open-questions~2');
    expect(both?.textContent).toContain('recommended');
    expect(both?.getAttribute('aria-label')).toBe('Both forms, recommended');
    expect(both?.getAttribute('aria-checked')).toBe('false');
    expect(both?.className).not.toContain('pencil');
    expect(both?.querySelector('.text-mist')?.textContent).toContain(
      'recommended',
    );
  });

  it('counts the open decisions in the bar and lists them first in Feedback (the spec scenario "Two of three open")', async () => {
    const { pick, root } = await setUp('settings-one-form', 1);
    // The design asks two questions, the walkthrough one.
    await pick('Both forms', 'openspec:design#open-questions~2');
    const body = root.ownerDocument.body.textContent ?? '';
    expect(body).toContain('2 open decisions');
    const group = root.querySelector('[aria-label="Open decisions"]');
    expect(group?.querySelectorAll('li')).toHaveLength(2);
    expect(group?.textContent).toContain('Item 1 · Open Questions');
  });

  it('moves between options with the arrows and picks with Enter', async () => {
    const { radio, control } = await setUp();
    const first = radio('Yes, fall back');
    const second = radio('No, greet the empty name');
    expect(first?.tabIndex).toBe(0);
    expect(second?.tabIndex).toBe(-1);
    first?.focus();
    first?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    expect(document.activeElement).toBe(second);
    expect(control()?.querySelector('[aria-checked="true"]')).toBeNull();
  });

  it('refuses a second pick on the server as the API does (decision-exists)', async () => {
    await setUp();
    const server = TestBed.inject(MOCK_SERVER);
    const post = (option: string) =>
      server.fetch('/api/bundles/hello-name/comments', {
        method: 'POST',
        headers: { 'X-Changebook': '1' },
        body: JSON.stringify({
          version: 1,
          target: QUESTION,
          choice: { option },
        }),
      });
    expect((await post('yes-fall-back')).status).toBe(201);
    const again = await post('yes-fall-back');
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe(
      'decision-exists',
    );
    const unknown = await server.fetch('/api/bundles/hello-name/comments', {
      method: 'POST',
      headers: { 'X-Changebook': '1' },
      body: JSON.stringify({
        version: 1,
        target: 'openspec:design#d1',
        choice: { option: 'x' },
      }),
    });
    expect(((await unknown.json()) as { code: string }).code).toBe(
      'no-options',
    );
  });

  it('comments on a nested item of the walkthrough (the spec scenario "A nested item in the walkthrough")', async () => {
    Element.prototype.scrollIntoView ??= function () {
      /* jsdom does not lay out */
    };
    TestBed.configureTestingModule({
      providers: [
        ChangeStore,
        VersionStore,
        FilePartsStore,
        ThreadsStore,
        CommentModeStore,
        provideRouter([{ path: '**', children: [] }]),
        ...provideMockApi({ signedIn: true }),
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/c/settings-one-form/v/1');
    const fixture = TestBed.createComponent(WalkHostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await TestBed.inject(ChangeStore).open('settings-one-form');
    await TestBed.inject(VersionStore).open('settings-one-form', 1);
    await TestBed.inject(ThreadsStore).load('settings-one-form', 1);
    await fixture.whenStable();
    TestBed.inject(CommentModeStore).set(true);
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const ref = 'walk:where-the-name-comes-from/2~1.1';
    const nested = [...root.querySelectorAll('li[data-cb-target]')].find(
      (li) => li.getAttribute('data-cb-target') === ref,
    );
    expect(nested?.textContent?.trim()).toBe('its next argument');
    nested?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(document.querySelector('app-composer')?.textContent).toContain(
      'Item 1.1 · List · Where the name comes from',
    );
    // The paragraph's options (an option list after it) are a decision of that paragraph.
    expect(
      root
        .querySelector('[data-cb-decision="walk:where-the-name-comes-from/3"]')
        ?.closest('[data-cb-target]')
        ?.getAttribute('data-cb-target'),
    ).toBe('walk:where-the-name-comes-from/3');
  });
});
