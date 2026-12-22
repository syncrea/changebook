import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { provideMockApi } from '../../data/mock/mock-api';
import { versionOf } from '../../data/mock/mock-data';
import { ThreadsStore } from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { ShortcutRegistry } from '../shortcuts';
import { Toasts } from '../toasts';
import { CommentFixtureComponent } from './comment-fixture.spec-support';
import { CommentLayerComponent } from './comment-layer.component';

@Component({
  selector: 'app-host',
  imports: [CommentFixtureComponent, CommentLayerComponent],
  template: `
    @if (version.index(); as index) {
      <app-comment-fixture
        [index]="index"
        [parts]="parts"
        [threads]="threads.threads()"
      />
    }
    <aside data-cb-composer-area>
      <p data-cb-target="patch:src/greet.ts#L3" data-cb-label="In the pane">
        A line in the pane
      </p>
      <div data-cb-composer></div>
    </aside>
    <figure data-cb-target="walk:second/9">
      <svg>
        <g id="top" data-cb-target="walk:second/9/api"><text>API</text></g>
        <g id="low" data-cb-target="walk:second/9/api" data-cb-twin="">
          <text>API</text>
        </g>
      </svg>
    </figure>
    <app-comment-layer />
  `,
})
class HostComponent {
  readonly version = inject(VersionStore);
  readonly threads = inject(ThreadsStore);
  readonly parts = versionOf('hello-bundle-v2').parts;
}

const OPEN_LINE = 'patch:src/greet.ts#L8'; // the seeded open thread is on L4–L8

describe('comment mode', () => {
  const setUp = async () => {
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
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await TestBed.inject(ChangeStore).open('hello-name');
    await TestBed.inject(VersionStore).open('hello-name', 2);
    await TestBed.inject(ThreadsStore).load('hello-name', 2);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const target = (ref: string): HTMLElement =>
      root.querySelector(`[data-cb-target="${ref}"]`) as HTMLElement;
    const composer = (): HTMLElement | null =>
      document.querySelector('app-composer');
    const settle = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    return {
      fixture,
      root,
      target,
      composer,
      settle,
      mode: TestBed.inject(CommentModeStore),
      threads: TestBed.inject(ThreadsStore),
    };
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('opens the composer for the paragraph when a link in it is clicked, and the link does not navigate', async () => {
    const { target, composer, mode, settle } = await setUp();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    mode.set(true);
    await settle();
    const link = target('walk:intro/1').querySelector('a') as HTMLElement;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    await settle();
    expect(click.defaultPrevented).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(composer()?.textContent).toContain('¶ 1 · Intro');
    expect(target('walk:intro/1').hasAttribute('data-cb-picked')).toBe(true);
  });

  it('picks a range by dragging over diff lines, on the side of the first line, and saves it as a draft with a dashed pin', async () => {
    const { target, composer, mode, settle, threads } = await setUp();
    mode.set(true);
    await settle();
    const press = (type: string, ref: string): void => {
      target(ref).dispatchEvent(
        new PointerEvent(type, { bubbles: true, button: 0, buttons: 1 }),
      );
    };
    press('pointerdown', 'patch:src/greet.ts#L1');
    press('pointermove', 'patch:src/greet.ts#old-L3');
    press('pointermove', 'patch:src/greet.ts#L2');
    press('pointerup', 'patch:src/greet.ts#L2');
    await settle();
    expect(composer()?.textContent).toContain('Lines 1–2 · greet.ts');
    const text = composer()?.querySelector('textarea') as HTMLTextAreaElement;
    text.value = 'Two lines for one arrow function?';
    text.dispatchEvent(new Event('input'));
    text.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
      }),
    );
    await vi.waitFor(() => expect(threads.drafts()).toHaveLength(1));
    await settle();
    expect(threads.drafts()[0]?.anchor.target).toBe('patch:src/greet.ts#L1-L2');
    expect(composer()).toBeNull();
    expect(mode.on()).toBe(true);
    const pin = target('patch:src/greet.ts#L2').querySelector(
      '[data-cb-ui="pin"]',
    );
    expect(pin?.className).toContain('border-dashed');
  });

  it('leaves the page alone while a finger scrolls it; a tap opens the composer', async () => {
    const { target, composer, mode, settle } = await setUp();
    mode.set(true);
    await settle();
    const touch = (type: string, ref: string): void => {
      target(ref).dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          button: 0,
          buttons: 1,
          pointerType: 'touch',
        }),
      );
    };
    const line = 'patch:src/greet.ts#L1';
    touch('pointerover', line);
    touch('pointerdown', line);
    touch('pointermove', 'patch:src/greet.ts#L2');
    touch('pointercancel', 'patch:src/greet.ts#L2');
    await settle();
    expect(
      document.querySelector('[data-cb-hover], [data-cb-picked]'),
    ).toBeNull();
    expect(composer()).toBeNull();
    touch('pointerdown', line);
    touch('pointerup', line);
    target(line).click();
    await settle();
    expect(composer()?.textContent).toContain('Line 1 · greet.ts');
  });

  it('outlines nothing after a tap until the mouse moves or Tab is pressed', async () => {
    const { target, mode, settle } = await setUp();
    mode.set(true);
    await settle();
    const point = (
      type: string,
      pointerType: string,
      clientX: number,
    ): void => {
      target('patch:src/greet.ts#L1').dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType, clientX }),
      );
    };
    const outlined = (): boolean =>
      document.querySelector('[data-cb-hover]') !== null;
    const requirement = target('spec:greeting#greet-by-name');
    point('pointerover', 'mouse', 5);
    expect(outlined()).toBe(true);
    point('pointerdown', 'touch', 5);
    expect(outlined()).toBe(false);
    // The composer gives the focus back; the page scrolls under the place of the tap.
    requirement.focus();
    point('pointerover', 'mouse', 5);
    point('pointerover', 'mouse', 5);
    expect(outlined()).toBe(false);
    point('pointerover', 'mouse', 9);
    expect(outlined()).toBe(true);
    point('pointerdown', 'touch', 5);
    requirement.blur();
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    requirement.focus();
    expect(outlined()).toBe(true);
  });

  it('docks an open thread under its diff line, and its pin hides and shows it', async () => {
    const { root, target, settle } = await setUp();
    await settle();
    const dock = root.querySelector(`[data-cb-dock="${OPEN_LINE}"]`);
    const docked = dock?.querySelector(':scope > [data-cb-ui]') as HTMLElement;
    expect(docked.textContent).toContain('What does');
    const pin = target(OPEN_LINE).querySelector(
      '[data-cb-ui="pin"]',
    ) as HTMLButtonElement;
    pin.click();
    await settle();
    expect(docked.hidden).toBe(true);
    pin.click();
    await settle();
    expect(docked.hidden).toBe(false);
  });

  it('works by keyboard: targets take focus, Enter opens the composer, Esc closes it', async () => {
    const { target, composer, mode, settle } = await setUp();
    const keys = TestBed.inject(ShortcutRegistry);
    mode.set(true);
    await settle();
    const requirement = target('spec:greeting#greet-by-name');
    expect(requirement.getAttribute('tabindex')).toBe('0');
    requirement.focus();
    requirement.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await settle();
    expect(composer()?.textContent).toContain("Requirement 'Greet by name'");
    keys.handle(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(composer()).toBeNull();
    expect(mode.on()).toBe(true);
    mode.set(false);
    await settle();
    expect(requirement.hasAttribute('tabindex')).toBe(false);
  });

  it('opens nothing for a selection across two parts and says why', async () => {
    const { target, composer, mode, settle } = await setUp();
    mode.set(true);
    await settle();
    const range = document.createRange();
    range.setStart(target('walk:intro/1').firstChild as Node, 2);
    range.setEnd(
      target('patch:src/greet.ts#L1').querySelector('td:last-child')
        ?.lastChild as Node,
      3,
    );
    document.getSelection()?.removeAllRanges();
    document.getSelection()?.addRange(range);
    target('walk:intro/1').dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true }),
    );
    await settle();
    expect(composer()).toBeNull();
    expect(TestBed.inject(Toasts).toasts()).toHaveLength(1);
  });

  it('docks the composer in the pane for a target inside it', async () => {
    const { root, composer, mode, settle } = await setUp();
    mode.set(true);
    await settle();
    const inPane = root.querySelector('aside [data-cb-target]') as HTMLElement;
    inPane.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true }),
    );
    await settle();
    expect(composer()?.parentElement?.hasAttribute('data-cb-composer')).toBe(
      true,
    );
    expect(composer()?.className).not.toContain('shadow-pop');
  });

  it('picks a participant by its lower box, and gives the focus back to the upper one', async () => {
    const { root, composer, mode, settle } = await setUp();
    mode.set(true);
    await settle();
    const top = root.querySelector('#top') as SVGElement;
    const low = root.querySelector('#low') as SVGElement;
    expect(top.getAttribute('tabindex')).toBe('0');
    expect(low.hasAttribute('tabindex')).toBe(false);
    low
      .querySelector('text')
      ?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      );
    await settle();
    expect(composer()?.textContent).toContain("Node 'api'");
    TestBed.inject(ShortcutRegistry).handle(
      new KeyboardEvent('keydown', { key: 'Escape' }),
    );
    await settle();
    expect(composer()).toBeNull();
    expect(document.activeElement).toBe(top);
  });
});
