import {
  FLOWCHART_BARE_RESERVED_IDS,
  FLOWCHART_RESERVED_IDS,
  parseDiagram,
} from '@changebook/format';

import { findNodes, renderDiagram, stripDirectives } from './mermaid';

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
