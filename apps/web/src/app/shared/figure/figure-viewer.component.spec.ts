import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { Subject } from 'rxjs';

import { trustSvg } from '../render-markdown';
import type { Figure } from './figure';
import { FigureComments, type FigureCommentHost } from './figure-comments';
import { FigureViewerComponent } from './figure-viewer.component';

const SVG =
  '<svg viewBox="0 0 400 200" style="max-width: 400px">' +
  '<g id="flowchart-main-1" data-cb-target="walk:cli/2/main" data-cb-label="Node \'main\'" class="cb-link" data-ref="patch:src/greet.ts#L4-L8" role="link" tabindex="0" aria-label="main, opens patch:src/greet.ts#L4-L8"><rect width="80" height="30"></rect><text>main</text></g>' +
  '<g id="flowchart-argv-0" data-cb-target="walk:cli/2/argv"><rect width="80" height="30"></rect></g>' +
  '</svg>';

describe('the figure viewer', () => {
  beforeEach(() => {
    // jsdom lays nothing out: the stage is a 1000 × 600 screen.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 600 }),
    );
  });
  afterEach(() => vi.restoreAllMocks());

  const open = (make: (sanitizer: DomSanitizer) => Figure) => {
    const ref = {
      close: vi.fn(),
      disableClose: false,
      backdropClick: new Subject<MouseEvent>(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogRef, useValue: ref },
        {
          provide: DIALOG_DATA,
          useFactory: () => make(TestBed.inject(DomSanitizer)),
        },
      ],
    });
    const fixture = TestBed.createComponent(FigureViewerComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const button = (label: string): HTMLButtonElement =>
      [...element.querySelectorAll('button')].find((b) =>
        b.getAttribute('aria-label')?.startsWith(label),
      ) as HTMLButtonElement;
    const stage = element.querySelector('[data-autofocus]') as HTMLElement;
    const press = (key: string): void => {
      stage.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    return { fixture, ref, element, button, stage, press };
  };

  const diagram = (followable: boolean) => (sanitizer: DomSanitizer) =>
    ({
      kind: 'diagram',
      label: 'Diagram · Then the command line…',
      svg: trustSvg(sanitizer, SVG),
      followable,
    }) as const;

  it('shows the same SVG, without comments on the page no comment target, its linked nodes still links', async () => {
    const { fixture, element } = open(diagram(true));
    await fixture.whenStable();
    expect(element.querySelector('h2')?.textContent).toContain(
      'Diagram · Then the command line…',
    );
    expect(element.querySelector('svg[viewBox="0 0 400 200"]')).not.toBeNull();
    const content = element.querySelector(
      '[data-autofocus] > div',
    ) as HTMLElement;
    // Fitted: twice its size at most (800 × 400 in a 1000 × 600 stage), centred.
    expect(content.style.width).toBe('800px');
    expect(content.style.transform).toBe('translate(100px, 100px)');
    expect(element.querySelector('[data-cb-target]')).toBeNull();
    const link = element.querySelector('[data-ref]');
    expect(link?.getAttribute('role')).toBe('link');
  });

  it('zooms in, out and back to fit, by buttons and keys', async () => {
    const { fixture, button, press, element } = open(diagram(false));
    await fixture.whenStable();
    const level = (): string =>
      [...element.querySelectorAll('button')]
        .map((b) => b.getAttribute('aria-label') ?? '')
        .find((label) => /^Zoom \d/.test(label)) ?? '';
    const fitted = level();
    button('Zoom in').click();
    fixture.detectChanges();
    expect(level()).not.toBe(fitted);
    press('0');
    expect(level()).toBe(fitted);
    press('-');
    expect(level()).not.toBe(fitted);
    press('=');
    expect(level()).toBe(fitted);
    const content = element.querySelector(
      '[data-autofocus] > div',
    ) as HTMLElement;
    const before = content.style.transform;
    press('ArrowLeft');
    expect(content.style.transform).not.toBe(before);
  });

  it('closes on Esc and keeps the key from the page', async () => {
    const { fixture, ref, stage } = open(diagram(false));
    await fixture.whenStable();
    const page = vi.fn();
    document.addEventListener('keydown', page);
    stage.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    document.removeEventListener('keydown', page);
    expect(ref.close).toHaveBeenCalledWith();
    expect(page).not.toHaveBeenCalled();
  });

  it('answers a linked node clicked or entered, for the page to follow', async () => {
    const { fixture, ref, element } = open(diagram(true));
    await fixture.whenStable();
    const node = element.querySelector('[data-ref]') as SVGGElement;
    node.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(ref.close).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'patch:src/greet.ts#L4-L8' }),
    );
    ref.close.mockClear();
    node.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(ref.close).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'patch:src/greet.ts#L4-L8' }),
    );
  });

  it('leaves the nodes plain where nothing could follow them', async () => {
    const { fixture, ref, element } = open(diagram(false));
    await fixture.whenStable();
    expect(element.querySelector('[data-ref], [role="link"]')).toBeNull();
    element
      .querySelector('rect')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('shows an image with its name', () => {
    const { element } = open(() => ({
      kind: 'image',
      label: 'flow.svg',
      src: '/api/bundles/x/versions/1/files/assets/flow.svg',
    }));
    const image = element.querySelector('img');
    expect(image?.getAttribute('src')).toBe(
      '/api/bundles/x/versions/1/files/assets/flow.svg',
    );
    expect(image?.alt).toBe('flow.svg');
  });

  describe('with comments on the page', () => {
    const on = signal(false);
    const host = {
      on,
      drafts: signal(2),
      openDecisions: signal(0),
      label: signal(null),
      toggle: vi.fn(() => on.update((v) => !v)),
      review: vi.fn(),
      escape: vi.fn(() => false),
      settle: vi.fn(() => true),
      moved: vi.fn(),
      refresh: vi.fn(),
    } satisfies FigureCommentHost;
    const large = async (target: string | undefined = 'walk:cli/2') => {
      on.set(false);
      const opened = open((sanitizer) => {
        TestBed.inject(FigureComments).host.set(host);
        const figure = diagram(true)(sanitizer);
        return target === '' ? figure : { ...figure, target };
      });
      await opened.fixture.whenStable();
      return opened;
    };
    afterEach(() => vi.clearAllMocks());

    it('keeps the places of the diagram and is one itself', async () => {
      const { element } = await large();
      expect(
        [...element.querySelectorAll('[data-cb-target]')].map((el) =>
          el.getAttribute('data-cb-target'),
        ),
      ).toEqual(['walk:cli/2', 'walk:cli/2/main', 'walk:cli/2/argv']);
      expect(host.refresh).toHaveBeenCalled();
    });

    it('switches comment mode by its button and `c`, with the banner in the viewer', async () => {
      const { fixture, element, button, press } = await large();
      expect(element.hasAttribute('data-commenting')).toBe(false);
      button('Comment').click();
      fixture.detectChanges();
      expect(element.hasAttribute('data-commenting')).toBe(true);
      expect(button('Comment').getAttribute('aria-pressed')).toBe('true');
      expect(element.textContent).toContain('2 drafts');
      button('Review and send').click();
      expect(host.review).toHaveBeenCalled();
      press('c');
      expect(element.hasAttribute('data-commenting')).toBe(false);
    });

    it('leaves what comment mode has open before it closes', async () => {
      const { ref, press } = await large();
      host.escape.mockReturnValueOnce(true);
      press('Escape');
      expect(ref.close).not.toHaveBeenCalled();
      press('Escape');
      expect(ref.close).toHaveBeenCalled();
    });

    it('stays open while a comment is typed', async () => {
      const { ref, button } = await large();
      host.settle.mockReturnValueOnce(false);
      button('Close').click();
      expect(ref.close).not.toHaveBeenCalled();
    });

    it('takes a drag for no click on a place', async () => {
      const { element, stage } = await large();
      document.body.append(element);
      const clicked = vi.fn();
      document.addEventListener('click', clicked, true);
      const node = element.querySelector('rect') as SVGElement;
      const pointer = (type: string, x: number): void => {
        node.dispatchEvent(
          new PointerEvent(type, { bubbles: true, clientX: x, clientY: 5 }),
        );
      };
      const click = (): void => {
        node.dispatchEvent(
          new MouseEvent('click', { bubbles: true, shiftKey: true }),
        );
      };
      pointer('pointerdown', 5);
      pointer('pointermove', 60);
      pointer('pointerup', 60);
      click();
      expect(clicked).not.toHaveBeenCalled();
      pointer('pointerdown', 5);
      pointer('pointerup', 5);
      click();
      expect(clicked).toHaveBeenCalledTimes(1);
      document.removeEventListener('click', clicked, true);
      expect(stage.isConnected).toBe(true);
      element.remove();
    });

    it('offers no comments on a figure that is no place', async () => {
      const { element, button } = await large('');
      expect(button('Comment')).toBeUndefined();
      expect(element.querySelector('[data-cb-target]')).toBeNull();
    });
  });

  it('closes on a click on the scrim', () => {
    const { ref } = open(diagram(false));
    ref.backdropClick.next(new MouseEvent('click'));
    expect(ref.close).toHaveBeenCalled();
  });
});
