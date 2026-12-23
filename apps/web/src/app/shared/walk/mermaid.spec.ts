import {
  COMMENTABLE_DIAGRAMS,
  encodeNode,
  FLOWCHART_BARE_RESERVED_IDS,
  FLOWCHART_RESERVED_IDS,
  parseDiagram,
} from '@changebook/format';
import {
  BOX_FIXTURE,
  DIAGRAM_FIXTURE,
  SEQUENCE_FIXTURE,
} from '@changebook/format/testing/diagrams';

import { findNodes, unmarkDiagram } from './diagram-parts';
import { finishDiagram, renderDiagram, stripDirectives } from './mermaid';

/**
 * Renders with the real, pinned Mermaid (add-web D5, Risks): when an update renames the node groups, these fail.
 * jsdom has no layout, so text measures by its length.
 */
const measure = function (this: SVGElement): DOMRect {
  const length = (this.textContent ?? '').length;
  return { x: 0, y: 0, width: length * 7, height: 16 } as DOMRect;
};

beforeAll(() => {
  const proto = window.SVGElement.prototype as unknown as Record<
    string,
    unknown
  >;
  proto['getBBox'] ??= measure;
  proto['getComputedTextLength'] ??= function (this: SVGElement) {
    return (this.textContent ?? '').length * 7;
  };
  // The layout of architecture diagrams (cytoscape) measures its labels on a canvas, which jsdom does not have.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    new Proxy(
      { measureText: (text: string) => ({ width: text.length * 7 }) },
      {
        get: (known, name) =>
          name in known ? known.measureText : () => undefined,
        set: () => true,
      },
    ) as unknown as RenderingContext,
  );
});

const dom = (svg: string): HTMLElement => {
  const holder = document.createElement('div');
  holder.innerHTML = svg;
  return holder;
};

describe('rendering Mermaid diagrams', () => {
  it.each([
    [
      'flowchart (the example bundle)',
      'flowchart LR\n  argv[argv] --> main[main reads --name] --> greet[greet name]\n  click main "patch:src/greet.ts#L4-L8"\n  click greet "patch:src/greet.ts#L1-L2"',
    ],
    [
      'flowchart (the approved example page)',
      'flowchart TD\n  req(["request with an API key"]) --> limiter["limitByKey takes a token"]\n  limiter <--> store[("Redis buckets")]\n  limiter -->|token left| handler["route handler"]\n  limiter -->|empty| deny["429 + Retry-After"]\n  click limiter href "patch:src/limit/middleware.ts#L18-L31"',
    ],
    [
      'class diagram',
      'classDiagram\n  class Store\n  class RedisStore\n  Store <|-- RedisStore\n  click RedisStore href "patch:src/store.ts#L1"',
    ],
    [
      'state diagram',
      'stateDiagram-v2\n  [*] --> Open\n  Open --> Resolved\n  Resolved --> Open\n  click Open "spec:threads"',
    ],
  ])(
    'finds every node of a %s and links the clicked ones',
    async (_, source) => {
      const diagram = parseDiagram(source);
      const links = Object.fromEntries(
        diagram.clicks.map((click) => [click.node, click.ref]),
      );
      const rendered = await renderDiagram(diagram, {
        place: 'walk:second/1',
        links,
      });
      if (!rendered.ok) throw new Error(rendered.error);
      const root = dom(rendered.svg);
      const found = findNodes(root, diagram);
      const expected = diagram.nodes
        .map((n) => n.id)
        .filter((id) => id !== '*');
      expect([...found.keys()].sort()).toEqual([...expected].sort());
      for (const id of expected)
        expect(
          root.querySelector(`[data-cb-target="walk:second/1/${id}"]`),
        ).not.toBeNull();
      const linked = Array.from(root.querySelectorAll('[data-ref]')).map((g) =>
        g.getAttribute('data-ref'),
      );
      expect(linked.sort()).toEqual(Object.values(links).sort());
      expect(root.querySelector('[role="link"][tabindex="0"]')).not.toBeNull();
    },
  );

  it('shows an HTML label as text, with no handler in the page (spec "A Mermaid label with HTML")', async () => {
    const diagram = parseDiagram(
      'flowchart LR\n  a["<b onclick=alert(1)>x</b>"] --> b[y]',
    );
    const rendered = await renderDiagram(diagram, {
      place: 'walk:s/1',
      links: {},
    });
    if (!rendered.ok) throw new Error(rendered.error);
    const root = dom(rendered.svg);
    expect(
      root.querySelector('[onclick], b, foreignObject, script'),
    ).toBeNull();
    expect(rendered.svg).not.toMatch(/onclick=/i);
  });

  it('names a node whose label wraps with the space between its rows', async () => {
    const diagram = parseDiagram('flowchart LR\n  main[main reads the name]');
    const rendered = await renderDiagram(diagram, {
      place: 'walk:second/1',
      links: {},
    });
    if (!rendered.ok) throw new Error(rendered.error);
    const node = dom(rendered.svg).querySelector(
      '[data-cb-target="walk:second/1/main"]',
    );
    expect(node?.getAttribute('data-cb-label')).toBe(
      "Node 'main reads the name'",
    );
  });

  it('answers the error of a source Mermaid cannot read', async () => {
    const rendered = await renderDiagram(
      parseDiagram('flowchart LR\n  a[x --> ((('),
      { place: 'walk:s/1', links: {} },
    );
    expect(rendered.ok).toBe(false);
  });

  // The format's list of node ids Mermaid takes for keywords (`mermaid-reserved-id`) holds for the pinned Mermaid.
  const renders = async (source: string): Promise<boolean> =>
    (
      await renderDiagram(parseDiagram(source), {
        place: 'walk:s/1',
        links: {},
      })
    ).ok;

  it.each([
    ...FLOWCHART_RESERVED_IDS.flatMap((id) => [
      `  a --> ${id}[x]`,
      `  a --> ${id}-x`,
    ]),
    ...FLOWCHART_BARE_RESERVED_IDS.map((id) => `  a --> ${id}`),
  ])(
    'fails to render a keyword as a node id, as the format reports (%s)',
    async (line) => {
      const source = `flowchart LR\n${line}`;
      expect(parseDiagram(source).reservedIds).not.toEqual([]);
      expect(await renders(source)).toBe(false);
    },
  );

  it.each([
    ...FLOWCHART_RESERVED_IDS.flatMap((id) => [
      `  a --> ${id}x[x]`,
      `  a --> x-${id}`,
      `  a --> ${id.toUpperCase()}`,
    ]),
    ...FLOWCHART_BARE_RESERVED_IDS.map((id) => `  a --> ${id}[x]`),
    '  a --> direction --> default --> LR',
  ])('renders what the format lets through (%s)', async (line) => {
    const source = `flowchart LR\n${line}`;
    expect(parseDiagram(source).reservedIds).toEqual([]);
    expect(await renders(source)).toBe(true);
  });

  it('removes directives, also ones spread over lines', () => {
    expect(
      stripDirectives(
        "%%{init: {'securityLevel': 'loose'}}%%\nflowchart LR\n  a",
      ),
    ).toBe('\nflowchart LR\n  a');
    expect(stripDirectives('%%{\n init: {}\n}%%\ngraph TD')).toBe('\ngraph TD');
  });
});

describe('the parts of diagrams as comment targets', () => {
  const PLACE = 'walk:login/1';
  const MARKS = { place: PLACE, links: {} };

  const render = async (source: string): Promise<HTMLElement> => {
    const rendered = await renderDiagram(parseDiagram(source), MARKS);
    if (!rendered.ok) throw new Error(rendered.error);
    return dom(rendered.svg);
  };
  const refs = (root: ParentNode, selector: string): (string | null)[] =>
    Array.from(root.querySelectorAll(selector)).map((el) =>
      el.getAttribute('data-cb-target'),
    );
  const words = (element: Element | null): string =>
    (element?.textContent ?? '').replace(/[\s\u200B]+/g, ' ').trim();
  const target = (root: ParentNode, ref: string): Element => {
    const found = root.querySelector(`[data-cb-target="${ref}"]`);
    if (found === null) throw new Error(`${ref} is not marked`);
    return found;
  };

  it('has a fixture for every kind whose parts are places', () => {
    const kinds = new Set(
      DIAGRAM_FIXTURE.map((c) => parseDiagram(c.source).type),
    );
    const missing = COMMENTABLE_DIAGRAMS.filter(
      (type) => !kinds.has(type) && !/^C4|^block$/.test(type),
    );
    expect(missing).toEqual([
      'flowchart',
      'graph',
      'classDiagram',
      'stateDiagram',
      'stateDiagram-v2',
    ]);
  });

  it.each(SEQUENCE_FIXTURE.map((c) => [c.name, c] as const))(
    'marks every participant, message and note of a sequence diagram: %s',
    async (_, expected) => {
      const root = await render(expected.source);
      const boxes = expected.boxes.map(([id]) => `${PLACE}/${encodeNode(id)}`);
      const parts = refs(root, '[data-cb-target]:not([data-cb-twin])');
      expect(parts.slice(0, boxes.length)).toEqual(boxes);
      const messages = expected.messages ?? [];
      const notes = expected.notes ?? [];
      expect(parts.slice(boxes.length).sort()).toEqual(
        [
          ...messages.map((_m, i) => `${PLACE}~m${i + 1}`),
          ...notes.map((_n, i) => `${PLACE}~n${i + 1}`),
        ].sort(),
      );
      expected.boxes.forEach(([id, label]) =>
        expect(words(target(root, `${PLACE}/${encodeNode(id)}`))).toBe(label),
      );
      messages.forEach(([, , text], i) => {
        const group = target(root, `${PLACE}~m${i + 1}`);
        expect(words(group).replace(/ ?\b(10|15)$/, '')).toBe(
          text.replace(/^(10|15)$/, ''),
        );
        expect(group.querySelectorAll('[class*="messageLine"]')).toHaveLength(
          1,
        );
        expect(
          Number(group.firstElementChild?.getAttribute('height')),
        ).toBeGreaterThan(0);
      });
      notes.forEach(([, text], i) =>
        expect(words(target(root, `${PLACE}~n${i + 1}`))).toBe(text),
      );
      const twins = refs(root, '[data-cb-twin]');
      expect([...twins].sort()).toEqual(
        expected.boxes
          .filter(([id]) => expected.unnamedBelow?.includes(id) !== true)
          .map(([id]) => `${PLACE}/${encodeNode(id)}`)
          .sort(),
      );
      expect(
        root.querySelector('[data-et], [data-id], [data-from], [data-to]'),
      ).toBeNull();
    },
  );

  it('puts notes between the messages above and below them, for the Tab key', async () => {
    const root = await render(
      'sequenceDiagram\n  A->>B: one\n  Note over A: between\n  B->>A: two\n  Note over B: last',
    );
    expect(refs(root, '[data-cb-target]:not([data-cb-twin])')).toEqual([
      `${PLACE}/A`,
      `${PLACE}/B`,
      `${PLACE}~m1`,
      `${PLACE}~n1`,
      `${PLACE}~m2`,
      `${PLACE}~n2`,
    ]);
  });

  it('keeps the lines of one message apart in its text', async () => {
    const root = await render('sequenceDiagram\n  A->>B: one<br/>two');
    expect(target(root, `${PLACE}~m1`).textContent?.trim()).toBe('one\ntwo');
  });

  it.each(BOX_FIXTURE.map((c) => [c.name, c] as const))(
    'marks every box: %s',
    async (_, expected) => {
      const root = await render(expected.source);
      expect(refs(root, '[data-cb-target]').sort()).toEqual(
        expected.boxes.map(([id]) => `${PLACE}/${encodeNode(id)}`).sort(),
      );
      // A composite block and a service without a title are drawn without a name.
      for (const [id, label] of expected.boxes) {
        const drawn = words(target(root, `${PLACE}/${encodeNode(id)}`));
        if (!['grp', 'g2', 'bare'].includes(id))
          expect(drawn.replace(/ /g, '')).toContain(label.replace(/ /g, ''));
        else expect(drawn).toBe('');
      }
    },
  );

  it('does not take a box for another one whose id ends in its id', async () => {
    const root = await render(
      'C4Context\n  System(web-app, "Web")\n  System(app, "App")',
    );
    expect(words(target(root, `${PLACE}/app`))).toContain('App');
    expect(words(target(root, `${PLACE}/web-app`))).toContain('Web');
  });

  describe('when the drawing and the source do not agree', () => {
    const source =
      'sequenceDiagram\n  A->>B: one\n  Note over A: n\n  B->>A: two\n  A->>B: three';
    const arrow = (n: number): string =>
      `<text class="messageText" x="50" y="${n * 40}">m${n}</text><line class="messageLine0" x1="0" x2="100" y1="${n * 40 + 20}" y2="${n * 40 + 20}" data-et="message" data-from="${n === 2 ? 'B' : 'A'}" data-to="${n === 2 ? 'A' : 'B'}"/>`;
    const note =
      '<g data-et="note"><rect class="note" y="5"/><text>n</text></g>';
    const finish = (body: string): (string | null)[] =>
      refs(
        dom(
          finishDiagram(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`,
            parseDiagram(source),
            MARKS,
          ),
        ),
        '[data-cb-target]',
      );
    const messages = [`${PLACE}~m1`, `${PLACE}~m2`, `${PLACE}~m3`];

    it('marks all when they do', () => {
      expect(finish(note + arrow(1) + arrow(2) + arrow(3))).toEqual([
        `${PLACE}~n1`,
        ...messages,
      ]);
    });

    it.each([
      ['one arrow less', arrow(1) + arrow(2)],
      ['one arrow more', arrow(1) + arrow(2) + arrow(3) + arrow(1)],
      ['another order', arrow(2) + arrow(1) + arrow(3)],
    ])('marks no message with %s', (_, arrows) => {
      expect(finish(note + arrows)).toEqual([`${PLACE}~n1`]);
    });

    it('marks no note with one note more, but the messages', () => {
      expect(finish(note + note + arrow(1) + arrow(2) + arrow(3))).toEqual(
        messages,
      );
    });
  });

  it('refuses marks a source brings itself', async () => {
    const root = await render(
      'sequenceDiagram\n  A->>B: <g data-cb-target="walk:x/1">x</g>',
    );
    expect(root.querySelector('[data-cb-target="walk:x/1"]')).toBeNull();
    const svg = finishDiagram(
      '<svg xmlns="http://www.w3.org/2000/svg"><g data-cb-target="walk:x/1" data-cb-twin="" data-ref="walk:x"><text>x</text></g></svg>',
      parseDiagram('sequenceDiagram\n  A->>B: x'),
      MARKS,
    );
    expect(svg).not.toMatch(/data-cb|data-ref/);
  });

  it('says how small a sequence diagram may be drawn on phones', async () => {
    const root = await render('sequenceDiagram\n  A->>B: x');
    const svg = root.querySelector('svg');
    const width = Number(svg?.getAttribute('viewBox')?.split(' ')[2]);
    expect(svg?.style.getPropertyValue('--diagram-min')).toBe(
      `${Math.ceil(width * 0.75)}px`,
    );
  });

  it('takes the marks out of a copy', async () => {
    const root = await render('sequenceDiagram\n  A->>B: x\n  Note over A: n');
    unmarkDiagram(root);
    expect(root.innerHTML).not.toMatch(/data-cb|cb-part|cb-area/);
    expect(words(root)).toContain('x');
  });
});
