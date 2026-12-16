import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { Thread } from '@changebook/format/contract';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { FilePartsStore } from '../../data/file-parts.store';
import { MOCK_SERVER, provideMockApi } from '../../data/mock/mock-api';
import { largePath, largeVersionOf, OWNER } from '../../data/mock/mock-data';
import { ThreadsStore } from '../../data/threads.store';
import { API_FETCH } from '../../data/transport';
import { VersionStore } from '../../data/version.store';
import { CommentLayerComponent } from '../../shared/comments/comment-layer.component';
import { ChangesTabComponent } from './changes-tab.component';

const ID = 'a-large-change';
/** The thread on a line of the 59th file, which starts folded. */
const FAR_LINE = `patch:${largePath(58)}#L10`;

@Component({
  selector: 'app-host',
  imports: [ChangesTabComponent, CommentLayerComponent],
  template: `<app-changes-tab /><app-comment-layer />`,
})
class HostComponent {}

/**
 * An `IntersectionObserver` that sees nothing until a spec says an element came into view: every body starts off
 * screen, as in a long page.
 */
class FakeObserver {
  static readonly all = new Set<FakeObserver>();
  readonly #seen = new Set<Element>();
  constructor(readonly callback: IntersectionObserverCallback) {
    FakeObserver.all.add(this);
  }
  observe(element: Element): void {
    this.#seen.add(element);
  }
  unobserve(element: Element): void {
    this.#seen.delete(element);
  }
  disconnect(): void {
    this.#seen.clear();
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  /** Tells the observers that see `element` that it came into view. */
  static enter(element: Element): void {
    for (const observer of FakeObserver.all)
      if (observer.#seen.has(element))
        observer.callback(
          [
            {
              target: element,
              isIntersecting: true,
            } as IntersectionObserverEntry,
          ],
          observer as unknown as IntersectionObserver,
        );
  }
}

describe('the Changes tab of a large change (lean-version-index D6, D7)', () => {
  const realObserver = globalThis.IntersectionObserver;
  const realMatchMedia = window.matchMedia;

  beforeEach(() => {
    globalThis.IntersectionObserver =
      FakeObserver as unknown as typeof IntersectionObserver;
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    Element.prototype.scrollIntoView ??= function () {
      // jsdom lays nothing out.
    };
  });

  afterEach(() => {
    globalThis.IntersectionObserver = realObserver;
    window.matchMedia = realMatchMedia;
    FakeObserver.all.clear();
    document.body.innerHTML = '';
  });

  const setUp = async (
    url = `/c/${ID}?tab=changes`,
    holdDiffs = false,
    walkthrough?: string,
  ) => {
    const sent: string[] = [];
    TestBed.configureTestingModule({
      providers: [
        ChangeStore,
        VersionStore,
        FilePartsStore,
        ThreadsStore,
        CommentModeStore,
        provideRouter([{ path: '**', children: [] }]),
        ...provideMockApi({ signedIn: true }),
        {
          provide: API_FETCH,
          useFactory: () => {
            const server = TestBed.inject(MOCK_SERVER);
            return (input: string, init?: RequestInit) => {
              sent.push(input);
              return holdDiffs && input.includes('/diff/')
                ? new Promise<Response>(() => undefined)
                : server.fetch(input, init);
            };
          },
        },
      ],
    });
    const version = largeVersionOf(60, ID, walkthrough);
    const thread: Thread = {
      id: 'c_farline001',
      anchor: { version: 1, target: FAR_LINE, snapshot: '' },
      author: OWNER,
      body: 'Why does the tenth value change?',
      createdAt: '2026-12-15T10:05:00Z',
      draft: false,
      state: 'open',
      replies: [],
      placement: { version: 1, result: 'same', target: FAR_LINE },
    };
    TestBed.inject(MOCK_SERVER).changes.push({
      id: ID,
      status: 'in-review',
      updatedAt: '2026-12-15T10:05:00Z',
      versions: [version],
      threads: [thread],
      reviews: [],
    });
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    await TestBed.inject(ChangeStore).open(ID);
    await TestBed.inject(VersionStore).open(ID, 1);
    const settle = async (): Promise<void> => {
      for (let i = 0; i < 3; i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
        await fixture.whenStable();
      }
    };
    await settle();
    const root = fixture.nativeElement as HTMLElement;
    const sheet = (i: number): HTMLElement =>
      root.querySelector(`[data-file="${largePath(i)}"]`) as HTMLElement;
    const fileRequests = (): readonly string[] =>
      sent.filter((url) => /\/(diff|files)\//.test(url));
    return {
      fixture,
      root,
      sheet,
      settle,
      fileRequests,
      tab: fixture.debugElement.children[0]
        ?.componentInstance as ChangesTabComponent,
      threads: TestBed.inject(ThreadsStore),
      router: TestBed.inject(Router),
    };
  };

  it('opens the first 50 files and loads none of them before they come near the screen', async () => {
    const { root, fileRequests } = await setUp();
    const folds = [
      ...root.querySelectorAll('app-file-diff header button[aria-expanded]'),
    ].map((button) => button.getAttribute('aria-expanded'));
    expect(folds.filter((open) => open === 'true')).toHaveLength(50);
    expect(folds.slice(50).every((open) => open === 'false')).toBe(true);
    expect(fileRequests()).toEqual([]);
  });

  it('loads the diff of a collapsed file when it is opened, and nothing of its neighbours (spec "Opening a collapsed file")', async () => {
    const { sheet, settle, fileRequests } = await setUp();
    (
      sheet(54).querySelector('header button[aria-expanded]') as HTMLElement
    ).click();
    await settle();
    expect(fileRequests().every((url) => url.includes(largePath(54)))).toBe(
      true,
    );
    expect(fileRequests().filter((url) => url.includes('/diff/'))).toHaveLength(
      1,
    );
    expect(
      sheet(54).querySelector(`[data-cb-target="patch:${largePath(54)}#L10"]`),
    ).not.toBeNull();
    expect(sheet(53).querySelector('[data-file-body]')).toBeNull();
    expect(sheet(55).querySelector('[data-file-body]')).toBeNull();
  });

  it('renders a body as it comes into view, and keeps its expanded context when others load', async () => {
    const { sheet, settle } = await setUp();
    const placeholder = (i: number): Element =>
      sheet(i).querySelector('header')?.nextElementSibling as Element;
    FakeObserver.enter(placeholder(1));
    await settle();
    const gap = sheet(1).querySelector('app-diff-view button') as HTMLElement;
    expect(gap.textContent).toContain('6');
    gap.click();
    await settle();
    const line3 = `[data-cb-target="patch:${largePath(1)}#L3"]`;
    expect(sheet(1).querySelector(line3)).not.toBeNull();
    FakeObserver.enter(placeholder(2));
    await settle();
    expect(sheet(2).querySelector('[data-file-body]')).not.toBeNull();
    expect(sheet(1).querySelector(line3)).not.toBeNull();
  });

  it("keeps the loading line in sight under the file's header while a body loads into its estimated box", async () => {
    const { sheet, settle } = await setUp(`/c/${ID}?tab=changes`, true);
    FakeObserver.enter(
      sheet(1).querySelector('header')?.nextElementSibling as Element,
    );
    await settle();
    const box = sheet(1).querySelector('[data-file-loading]') as HTMLElement;
    expect(parseFloat(box.style.minHeight)).toBeGreaterThan(0);
    const line = box.querySelector('app-file-loading') as HTMLElement;
    expect(line.querySelector('[role="status"]')?.textContent).toContain(
      'Loading the diff',
    );
    // Sticky within the box, just below the sticky bar and the file's sticky header.
    expect(line.classList).toContain('sticky');
    expect(line.classList).toContain('top-bar-11');
  });

  it('goes to a distant file from the tree only once its diff is shown (spec "From the tree to a distant file")', async () => {
    const { tab, settle } = await setUp();
    const shownWhenScrolled: boolean[] = [];
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {
      shownWhenScrolled.push(
        document.querySelector(
          `[data-file="${largePath(57)}"] [data-cb-target="patch:${largePath(57)}#L10"]`,
        ) !== null,
      );
    });
    tab.goTo(largePath(57));
    await settle();
    expect(shownWhenScrolled.length).toBeGreaterThan(0);
    expect(shownWhenScrolled.every(Boolean)).toBe(true);
    scrollTo.mockRestore();
  });

  it('reveals a thread on a line of a folded file: loads it, then scrolls to the line at once (spec "Revealing a thread on a line")', async () => {
    const scrolled: { element: Element; smooth: boolean }[] = [];
    const scrollIntoView = vi
      .spyOn(Element.prototype, 'scrollIntoView')
      .mockImplementation(function (
        this: Element,
        options?: boolean | ScrollIntoViewOptions,
      ) {
        scrolled.push({
          element: this,
          smooth: typeof options === 'object' && options.behavior === 'smooth',
        });
      });
    const { sheet, settle, threads } = await setUp(
      `/c/${ID}?tab=changes&thread=c_farline001`,
    );
    await threads.load(ID, 1);
    await settle();
    await settle();
    const line = sheet(58).querySelector(`[data-cb-target="${FAR_LINE}"]`);
    expect(line).not.toBeNull();
    expect(scrolled.some((s) => s.element === line)).toBe(true);
    expect(scrolled.some((s) => s.smooth)).toBe(false);
    scrollIntoView.mockRestore();
  });

  describe('filtered by walkthrough step', () => {
    const STORY = [
      '# A large change',
      '',
      `It starts with [the first file](patch:${largePath(0)}).`,
      '',
      '## Parse',
      '',
      `[One](patch:${largePath(55)}#L10) and [two](patch:${largePath(56)}).`,
      '',
      '## Render',
      '',
      '```mermaid',
      'flowchart LR',
      '  a[a] --> b[b]',
      `  click b "patch:${largePath(1)}#L10"`,
      '```',
      '',
      'Back to [parsing](walk:parse).',
      '',
    ].join('\n');
    const filtered = (url: string) =>
      setUp(`/c/${ID}?tab=changes${url}`, false, STORY);
    const shownFiles = (root: HTMLElement): (string | undefined)[] =>
      [...root.querySelectorAll<HTMLElement>('[data-file]')].map(
        (sheet) => sheet.dataset['file'],
      );
    const select = (root: HTMLElement): HTMLSelectElement =>
      root.querySelector('#changes-step') as HTMLSelectElement;

    it('offers all changes, each step that refers to files, and the files not in the story, with their counts', async () => {
      const { root } = await filtered('');
      expect(
        [...select(root).options].map((o) => [o.value, o.textContent?.trim()]),
      ).toEqual([
        ['', 'All changes (60)'],
        ['intro', 'Intro (1)'],
        ['parse', '1 · Parse (2)'],
        ['render', '2 · Render (1)'],
        ['none', 'Not in the story (56)'],
      ]);
      expect(shownFiles(root)).toHaveLength(60);
    });

    it('shows only the files of the step in ?step=, opens them, and loads nothing else', async () => {
      const { root, sheet, settle, fileRequests } =
        await filtered('&step=parse');
      expect(select(root).value).toBe('parse');
      expect(shownFiles(root)).toEqual([largePath(55), largePath(56)]);
      expect(
        [...root.querySelectorAll('app-file-tree-row')].map((row) =>
          row.textContent?.trim(),
        ),
      ).toHaveLength(3);
      // Past the fiftieth file in the whole change, yet open: the rule counts the filtered files.
      expect(
        [
          ...root.querySelectorAll(
            'app-file-diff header button[aria-expanded]',
          ),
        ].map((button) => button.getAttribute('aria-expanded')),
      ).toEqual(['true', 'true']);
      for (const i of [55, 56])
        FakeObserver.enter(
          sheet(i).querySelector('header')?.nextElementSibling as Element,
        );
      await settle();
      expect(fileRequests().length).toBeGreaterThan(0);
      expect(
        fileRequests().every(
          (url) => url.includes(largePath(55)) || url.includes(largePath(56)),
        ),
      ).toBe(true);
    });

    it('keeps the choice in the URL, merged with the other parameters, and back to all changes', async () => {
      const { root, router, settle, tab } = await filtered(
        `&at=${encodeURIComponent(`patch:${largePath(1)}#L10`)}`,
      );
      tab.pickStep('render');
      await settle();
      let params = router.parseUrl(router.url).queryParamMap;
      expect(params.get('step')).toBe('render');
      expect(params.get('tab')).toBe('changes');
      expect(params.get('at')).toBe(`patch:${largePath(1)}#L10`);
      expect(shownFiles(root)).toEqual([largePath(1)]);
      // A place outside the new filter leaves the URL, so it does not undo the choice.
      tab.pickStep('none');
      await settle();
      params = router.parseUrl(router.url).queryParamMap;
      expect(params.get('step')).toBe('none');
      expect(params.get('at')).toBeNull();
      expect(shownFiles(root)).toHaveLength(56);
      tab.pickStep('');
      await settle();
      params = router.parseUrl(router.url).queryParamMap;
      expect(params.has('step')).toBe(false);
      expect(shownFiles(root)).toHaveLength(60);
    });

    it('shows all changes again to go to a line outside the filter (?at=)', async () => {
      const { root, router, settle, sheet } = await filtered('&step=parse');
      await router.navigate([], {
        queryParams: { at: `patch:${largePath(30)}#L10` },
        queryParamsHandling: 'merge',
      });
      await settle();
      const params = router.parseUrl(router.url).queryParamMap;
      expect(params.has('step')).toBe(false);
      expect(params.get('at')).toBe(`patch:${largePath(30)}#L10`);
      expect(shownFiles(root)).toHaveLength(60);
      expect(
        sheet(30).querySelector(
          `[data-cb-target="patch:${largePath(30)}#L10"]`,
        ),
      ).not.toBeNull();
    });

    it('shows all changes again to reveal a thread outside the filter (?thread=)', async () => {
      const { root, router, settle, sheet, threads } = await filtered(
        '&step=parse&thread=c_farline001',
      );
      await threads.load(ID, 1);
      await settle();
      await settle();
      expect(router.parseUrl(router.url).queryParamMap.has('step')).toBe(false);
      expect(shownFiles(root)).toHaveLength(60);
      expect(
        sheet(58).querySelector(`[data-cb-target="${FAR_LINE}"]`),
      ).not.toBeNull();
    });

    it('has no step filter when no step refers to a file', async () => {
      const { root } = await setUp(
        `/c/${ID}?tab=changes&step=none`,
        false,
        '# A large change\n\nIt touches many files.\n\n## Why\n\nSee [why](walk:intro).\n',
      );
      expect(select(root)).toBeNull();
      expect(shownFiles(root)).toHaveLength(60);
    });
  });
});
