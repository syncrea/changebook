import { CdkPortalOutlet } from '@angular/cdk/portal';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { provideMockApi } from '../../data/mock/mock-api';
import { ReferenceService } from '../../data/reference.service';
import { ThreadsStore } from '../../data/threads.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { VersionStore } from '../../data/version.store';
import { RailSlot } from '../../shared/rail-slot';
import { ShortcutRegistry } from '../../shared/shortcuts';
import { WalkthroughTabComponent } from './walkthrough-tab.component';

/** The change page's part the tab needs: its stores, and the rail's column. */
@Component({
  imports: [CdkPortalOutlet, WalkthroughTabComponent],
  providers: [
    ChangeStore,
    VersionStore,
    FilePartsStore,
    ThreadsStore,
    CommentModeStore,
    RailSlot,
  ],
  template: `
    <nav><ng-template [cdkPortalOutlet]="rail.content()" /></nav>
    <app-walkthrough-tab />
  `,
})
class HostComponent {
  readonly rail = inject(RailSlot);
  readonly version = inject(VersionStore);
}

const press = (key: string): void =>
  TestBed.inject(ShortcutRegistry).handle(
    new KeyboardEvent('keydown', { key, cancelable: true }),
  );

describe('the walkthrough tab', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView ??= function () {
      /* jsdom does not lay out */
    };
  });

  const setUp = async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideMockApi({ signedIn: true })],
    });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.componentInstance.version.open('hello-name', 2);
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  };

  it('moves through the story with j and k, marking the rail and naming the step (spec "Moving through the story")', async () => {
    const { fixture, root } = await setUp();
    press('j');
    press('j');
    fixture.detectChanges();
    const current = root.querySelector('nav [aria-current="step"]');
    expect(current?.textContent?.trim()).toMatch(/^2/);
    expect(root.querySelector('[aria-live="polite"]')?.textContent).toContain(
      'Then the command line passes it on',
    );
    press('k');
    fixture.detectChanges();
    expect(
      root.querySelector('nav [aria-current="step"]')?.textContent?.trim(),
    ).toMatch(/^1/);
  });

  it('marks what is new since the version reviewed last, and dims only the numbers of the rest', async () => {
    const { fixture, root } = await setUp();
    expect(root.textContent).not.toContain('Since your review');
    await fixture.debugElement.injector.get(ChangeStore).open('hello-name');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.querySelector('[role="note"]')?.textContent).toContain(
        'Since your review of v1:',
      );
    });
    const marks = [...root.querySelectorAll('span[data-cb-ui="news"]')];
    expect(marks.length).toBeGreaterThan(0);
    expect(
      root.querySelector('nav button[aria-label*="since v1)"]'),
    ).not.toBeNull();
    expect(root.querySelector('[role="note"] a')?.getAttribute('href')).toBe(
      '/c/hello-name/compare/1/2',
    );
  });

  it('opens a reference in the pane on a click, and in its tab with Ctrl', async () => {
    const { fixture, root } = await setUp();
    const router = TestBed.inject(Router);
    const refs = TestBed.inject(ReferenceService);
    const chip = root.querySelector<HTMLAnchorElement>(
      'a[data-ref="patch:src/greet.ts#L4-L8"]',
    );
    chip?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
    );
    await fixture.whenStable();
    expect(refs.ref()).toBe('patch:src/greet.ts#L4-L8');
    fixture.detectChanges();
    expect(chip?.getAttribute('aria-expanded')).toBe('true');

    await router.navigateByUrl('/');
    chip?.dispatchEvent(
      new MouseEvent('click', {
        bubbles: true,
        cancelable: true,
        button: 0,
        ctrlKey: true,
      }),
    );
    await fixture.whenStable();
    expect(refs.tab()).toBe('changes');
    expect(refs.at()).toBe('patch:src/greet.ts#L4-L8');
    expect(refs.ref()).toBeNull();
  });

  it('leaves link clicks alone in comment mode', async () => {
    const { fixture, root } = await setUp();
    fixture.debugElement.injector.get(CommentModeStore).set(true);
    fixture.detectChanges();
    root
      .querySelector('a[data-ref]')
      ?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      );
    await fixture.whenStable();
    expect(TestBed.inject(ReferenceService).ref()).toBeNull();
  });
});
