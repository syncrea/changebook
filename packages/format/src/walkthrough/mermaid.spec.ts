import {
  FLOWCHART_BARE_RESERVED_IDS,
  FLOWCHART_RESERVED_IDS,
  parseDiagram,
} from './mermaid.js';

const reserved = (body: string, type = 'flowchart LR'): readonly string[] =>
  parseDiagram(`${type}\n${body}`).reservedIds.map((r) => r.id);

describe('reserved node ids', () => {
  it('finds a keyword as a node id with its line', () => {
    const diagram = parseDiagram(
      [
        'flowchart LR',
        '  signin --> cmds[todo- commands run]',
        '  cmds --> graph[Microsoft Graph /me/todo]',
      ].join('\n'),
    );
    expect(diagram.reservedIds).toEqual([
      { id: 'graph', keyword: 'graph', offset: 2 },
    ]);
    expect(diagram.nodes.map((n) => n.id)).not.toContain('graph');
  });

  it.each(FLOWCHART_RESERVED_IDS)(
    'refuses %s as a source, a target, bare and shaped',
    (keyword) => {
      expect(reserved(`  a --> ${keyword}[x]`)).toEqual([keyword]);
      expect(reserved(`  ${keyword}[x] --> a`)).toEqual([keyword]);
      expect(reserved(`  a --> ${keyword}`)).toEqual([keyword]);
      expect(reserved(`  a --> b[y] & ${keyword}`)).toEqual([keyword]);
      expect(reserved(`  a --> ${keyword}-x[x]`)).toEqual([`${keyword}-x`]);
      expect(reserved(`  a --> ${keyword}.x`)).toEqual([`${keyword}.x`]);
      expect(reserved(`  a --> ${keyword}[x]`, 'graph TD')).toEqual([keyword]);
    },
  );

  it.each(FLOWCHART_BARE_RESERVED_IDS)(
    'refuses %s only as a bare id',
    (keyword) => {
      expect(reserved(`  a --> ${keyword}`)).toEqual([keyword]);
      expect(reserved(`  ${keyword}-->a`)).toEqual([keyword]);
      expect(reserved(`  a --> ${keyword}[x]`)).toEqual([]);
      expect(reserved(`  a --> ${keyword} [x]`)).toEqual([]);
      expect(reserved(`  a --> ${keyword}-x`)).toEqual([]);
    },
  );

  it.each([
    ['longer words', '  a --> endpoint[x] --> graphql --> classes --> clicker'],
    ['other cases', '  a --> Graph[x] --> END --> Class'],
    ['an id ending in a keyword', '  a --> x-end[x] --> x.graph'],
    ['words that are no keyword', '  a --> direction --> default --> LR'],
    ['labels', '  a -->|graph| b["end of graph"] -- the end --> c(class)'],
    [
      'statements',
      '  subgraph graph [The graph]\n  direction TB\n  a\n  end\n  style a fill:#f00\n  class a foo\n  classDef foo fill:#f00\n  linkStyle default interpolate basis',
    ],
    ['comments and class names', '  a:::end --> b %% the end'],
    ['click lines', '  a --> b\n  click b href "walk:intro"'],
  ])('leaves alone %s', (_, body) => {
    expect(reserved(body)).toEqual([]);
  });

  it('only looks at flowcharts', () => {
    expect(
      parseDiagram('sequenceDiagram\n  graph->>end: x').reservedIds,
    ).toEqual([]);
  });

  it('counts lines from the original source, directives and clicks included', () => {
    const diagram = parseDiagram(
      '%%{init: {}}%%\nflowchart LR\n  click a "walk:intro"\n  a --> end',
    );
    expect(diagram.reservedIds).toEqual([
      { id: 'end', keyword: 'end', offset: 3 },
    ]);
  });

  it('maps every line of the source the web renders to its original line', () => {
    const diagram = parseDiagram(
      '%%{init: {}}%%\nflowchart LR\n  click a "walk:intro"\n  a --> b',
    );
    expect(diagram.source).toBe('flowchart LR\n  a --> b');
    expect(diagram.sourceLines).toEqual([1, 3]);
  });
});
