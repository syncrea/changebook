import { tableRows } from '@changebook/format';
import { ITEM_FIXTURE } from '@changebook/format/testing/items';
import { ROW_FIXTURE } from '@changebook/format/testing/rows';

import {
  DECISION_ATTR,
  OPTIONS_ATTR,
  renderMarkdown,
  sanitizeSvg,
  svgMarkup,
  type MarkdownOptions,
} from './render-markdown';

const dom = (html: string): HTMLElement => {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return holder;
};

describe('rendering Markdown safely', () => {
  it('shows raw HTML as text and drops script links (the spec scenario "Script in a walkthrough")', () => {
    const html = renderMarkdown(
      '<img src=x onerror=alert(1)> and [x](javascript:alert(1))\n\n<script>alert(2)</script>',
    );
    const root = dom(html);
    expect(root.querySelector('img, script, a')).toBeNull();
    expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(root.textContent).toContain('<script>alert(2)</script>');
    expect(root.textContent).toContain('and x');
    expect(root.querySelector('[onerror]')).toBeNull();
    expect(html).not.toMatch(/javascript:/i);
  });

  it.each([
    ['data:text/html,<b>x</b>'],
    ['vbscript:msgbox(1)'],
    ['relative/page.html'],
    ['#anchor'],
    ['//evil.example/x'],
  ])('keeps a link to %s as plain text', (href) => {
    const root = dom(renderMarkdown(`[here](${href})`));
    expect(root.querySelector('a')).toBeNull();
    expect(root.textContent?.trim()).toBe('here');
  });

  it('opens http(s) and mailto links in a new tab without an opener', () => {
    const root = dom(
      renderMarkdown('[a](https://example.org/x) [b](mailto:a@example.org)'),
    );
    const links = Array.from(root.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      'https://example.org/x',
      'mailto:a@example.org',
    ]);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.hasAttribute('data-ref')).toBe(false);
    }
  });

  it('turns a reference into a chip with its canonical reference, kind and lines', () => {
    const root = dom(
      renderMarkdown(
        '[`main`](patch:src/greet.ts#L4-L8) and [the decision](openspec:design#d1) and [x](patch:src/a.ts#L5-L5)',
      ),
    );
    const [main, decision, single] = Array.from(
      root.querySelectorAll<HTMLAnchorElement>('a[data-ref]'),
    );
    expect(main?.dataset['ref']).toBe('patch:src/greet.ts#L4-L8');
    expect(main?.dataset['refKind']).toBe('patch');
    expect(main?.querySelector('code')?.textContent).toBe('main');
    expect(main?.textContent).toContain('L4–8');
    expect(main?.getAttribute('href')).toBe(
      '?ref=patch%3Asrc%2Fgreet.ts%23L4-L8',
    );
    expect(decision?.textContent).toContain('D1');
    expect(single?.dataset['ref']).toBe('patch:src/a.ts#L5');
  });

  it('marks a chip whose reference does not resolve in the version', () => {
    const root = dom(
      renderMarkdown('[a](spec:greeting#gone) [b](spec:greeting)', {
        resolves: (ref) => ref === 'spec:greeting',
      }),
    );
    const [gone, there] = Array.from(root.querySelectorAll('a[data-ref]'));
    expect(gone?.hasAttribute('data-missing')).toBe(true);
    expect(there?.hasAttribute('data-missing')).toBe(false);
  });

  it('loads images only from the bundle, and not at all without an asset route', () => {
    const source =
      '![flow](asset:flow.png)\n\n![remote](https://example.org/a.png)';
    const withRoute = dom(
      renderMarkdown(source, { assetUrl: (path) => `/files/assets/${path}` }),
    );
    expect(
      Array.from(withRoute.querySelectorAll('img')).map((i) =>
        i.getAttribute('src'),
      ),
    ).toEqual(['/files/assets/flow.png']);
    expect(withRoute.textContent).toContain('remote');
    const without = dom(renderMarkdown(source));
    expect(without.querySelector('img')).toBeNull();
    expect(without.textContent).toContain('flow');
  });

  it('gives each bundle image a "View large" button that is no comment target', () => {
    const root = dom(
      renderMarkdown('![The flow](asset:flow.png)\n\n![](asset:img/b.png)', {
        assetUrl: (path) => `/files/assets/${path}`,
        target: 'walk:intro/1',
      }),
    );
    const buttons = Array.from(
      root.querySelectorAll<HTMLButtonElement>('button[data-cb-view-large]'),
    );
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'View large: The flow',
      'View large: img/b.png',
    ]);
    expect(buttons[0]?.type).toBe('button');
    expect(buttons[0]?.getAttribute('data-cb-ui')).toBe('view-large');
    expect(buttons[0]?.parentElement?.querySelector('img')?.alt).toBe(
      'The flow',
    );
    expect(buttons[0]?.textContent).toBe('');
  });

  it('keeps task lists as disabled checkboxes', () => {
    const root = dom(renderMarkdown('- [x] done\n- [ ] open'));
    const boxes = Array.from(root.querySelectorAll('input'));
    expect(boxes).toHaveLength(2);
    expect(boxes.every((b) => b.type === 'checkbox' && b.disabled)).toBe(true);
  });
});

describe('list items and decisions (add-list-items-and-quick-decisions D6)', () => {
  const words = (text: string | null): string =>
    (text ?? '').replace(/\s+/g, ' ').trim();
  const fixture = ITEM_FIXTURE.find((c) => !c.tasks);
  if (fixture === undefined) throw new Error('no fixture without tasks');
  const target = 'openspec:design#open-questions';
  const items = (root: HTMLElement) =>
    [...root.querySelectorAll('li[data-cb-target]')].map((li) => ({
      ref: li.getAttribute('data-cb-target'),
      text: words(li.textContent),
    }));

  it(`numbers the <li>s as the format does (the shared fixture "${fixture.name}")`, () => {
    const root = dom(renderMarkdown(fixture.markdown, { target }));
    expect(items(root)).toEqual(
      fixture.items.map((item) => ({
        ref: `${target}~${item.path}`,
        text: words(item.text),
      })),
    );
  });

  it('puts a decision slot with the options in place of every option list', () => {
    const root = dom(renderMarkdown(fixture.markdown, { target }));
    const slots = [...root.querySelectorAll(`[${DECISION_ATTR}]`)];
    expect(root.querySelector('ul li')?.textContent).not.toMatch(/^\( \)/);
    const decided = fixture.items.filter((i) => i.options !== undefined);
    expect(
      slots.map((slot) => ({
        target: slot.getAttribute(DECISION_ATTR),
        options: (
          JSON.parse(slot.getAttribute(OPTIONS_ATTR) ?? '[]') as {
            id: string;
            recommended?: boolean;
          }[]
        ).map((o) => `${o.id}${o.recommended ? '*' : ''}`),
      })),
    ).toEqual([
      ...decided.map((i) => ({
        target: `${target}~${i.path}`,
        options: (i.options ?? []).map(
          (id) => `${id}${id === i.recommended ? '*' : ''}`,
        ),
      })),
      { target, options: fixture.options ?? [] },
    ]);
    // A slot sits in its item (under the question), the text's own one at the end.
    expect(slots[0]?.parentElement?.getAttribute('data-cb-target')).toBe(
      `${target}~3`,
    );
  });

  it('counts on from an offset and appends the options a block gets from after it', () => {
    const root = dom(
      renderMarkdown('- a\n- b', {
        target: 'walk:s/2',
        itemOffset: 3,
        decision: [
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No', recommended: true },
        ],
      }),
    );
    expect(items(root).map((i) => i.ref)).toEqual(['walk:s/2~4', 'walk:s/2~5']);
    expect(root.lastElementChild?.getAttribute(DECISION_ATTR)).toBe('walk:s/2');
  });

  it('leaves lists plain without a target', () => {
    const root = dom(renderMarkdown(fixture.markdown));
    expect(root.querySelector('[data-cb-target]')).toBeNull();
    expect(root.querySelector(`[${DECISION_ATTR}]`)).toBeNull();
  });
});

describe('table rows (add-rows-and-diagram-parts D2, D10)', () => {
  const target = 'openspec:design#context';
  const rows = (html: string) =>
    [...dom(html).querySelectorAll('tr[data-cb-target]')].map((tr) => ({
      ref: tr.getAttribute('data-cb-target'),
      cells: [...tr.children].map((td) => td.textContent?.trim()).join('\t'),
    }));

  it.each(ROW_FIXTURE.filter((c) => !c.tasks))(
    'numbers the <tr>s as the format does ("$name")',
    ({ markdown, rows: expected }) => {
      expect(rows(renderMarkdown(markdown, { target }))).toEqual(
        expected.map(({ text }, i) => ({
          ref: `${target}~r${i + 1}`,
          cells: text,
        })),
      );
    },
  );

  it('leaves the header row to the whole, and list items their numbers', () => {
    const markdown = ROW_FIXTURE[1]?.markdown ?? '';
    const root = dom(renderMarkdown(markdown, { target }));
    expect(root.querySelector('thead [data-cb-target]')).toBeNull();
    expect(
      [...root.querySelectorAll('li')].map((li) =>
        li.getAttribute('data-cb-target'),
      ),
    ).toEqual([`${target}~1`, `${target}~1.1`, `${target}~2`]);
  });

  it('counts no rows of an option list, as the format does', () => {
    const table = '| a |\n| - |\n| 1 |';
    const markdown = `- ( ) One\n\n${table.replace(/^/gm, '  ')}\n- (*) Two\n\n${table}`;
    expect(tableRows(markdown)).toHaveLength(1);
    expect(
      rows(renderMarkdown(markdown, { target })).map((r) => r.ref),
    ).toEqual([`${target}~r1`]);
  });

  it('counts on from an offset, up to the rows the target has', () => {
    const table = '| a |\n| - |\n| 1 |\n| 2 |\n| 3 |';
    const refs = (options: MarkdownOptions) =>
      rows(renderMarkdown(table, options)).map((r) => r.ref);
    expect(refs({ target: 'walk:s/2', rowOffset: 4 })).toEqual([
      'walk:s/2~r5',
      'walk:s/2~r6',
      'walk:s/2~r7',
    ]);
    expect(refs({ target: 'walk:s/2', rowOffset: 4, rowCount: 5 })).toEqual([
      'walk:s/2~r5',
    ]);
    expect(refs({})).toEqual([]);
  });
});

describe('sanitizing Mermaid SVG', () => {
  it('removes script, foreignObject, links and handlers, keeps the drawing and its style', () => {
    const fragment = sanitizeSvg(
      '<svg id="d"><style>#d .node{fill:red}</style><script>alert(1)</script>' +
        '<g class="node" onclick="alert(1)"><rect width="4" height="4"/><text>x</text></g>' +
        '<foreignObject><div onmouseover="alert(1)">y</div></foreignObject>' +
        '<a href="javascript:alert(1)"><text>z</text></a></svg>',
    );
    const markup = svgMarkup(fragment);
    expect(markup).toContain('<style>');
    expect(markup).toContain('<rect');
    expect(markup).not.toMatch(
      /script|onclick|onmouseover|foreignObject|href/i,
    );
  });
});
