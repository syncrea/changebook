// The shared fixture of diagram parts (add-rows-and-diagram-parts D4, D5): what the format reads from a source and what
// the web finds in the SVG of the pinned Mermaid are both specced against it. The expectations were compared with
// Mermaid 12.2.0's own parser and drawing. Browser-safe: the web imports it as `@changebook/format/testing/diagrams`.

/** A message the fixture expects: from, to and its words. Its number is its place in the list, from 1. */
export type ExpectedMessage = readonly [from: string, to: string, text: string];

/** One diagram of the fixture and the parts it must give. */
export interface DiagramFixtureCase {
  readonly name: string;
  readonly source: string;
  /** Its boxes, in the order of the source: id and name (participants, entities, services, …). */
  readonly boxes: readonly (readonly [id: string, label: string])[];
  readonly messages?: readonly ExpectedMessage[];
  /** Its notes: the participants they stand over, and their words. */
  readonly notes?: readonly (readonly [
    over: readonly string[],
    text: string,
  ])[];
  /** Participants whose lower box has no name in the SVG, so only the upper one is a handle. */
  readonly unnamedBelow?: readonly string[];
}

/** The sequence diagrams both must agree on. */
export const SEQUENCE_FIXTURE: readonly DiagramFixtureCase[] = [
  {
    name: 'aliases and a message to oneself',
    source: `sequenceDiagram
  participant P as login page
  participant A as API
  P->>A: ask for a challenge
  A-->>P: challenge
  P->>P: sign it
  P->>S: 404
  S-->>P: 404
  S-->>P: 404`,
    boxes: [
      ['P', 'login page'],
      ['A', 'API'],
      ['S', 'S'],
    ],
    messages: [
      ['P', 'A', 'ask for a challenge'],
      ['A', 'P', 'challenge'],
      ['P', 'P', 'sign it'],
      ['P', 'S', '404'],
      ['S', 'P', '404'],
      ['S', 'P', '404'],
    ],
  },
  {
    name: 'every type of participant',
    source: `sequenceDiagram
  actor O as Owner
  participant B@{ "type" : "boundary" } as Edge
  participant C@{ "type" : "control" }
  participant E@{ "type" : "entity" }
  participant D@{ "type" : "database", "alias": "The DB" }
  participant Q@{ "type" : "queue" }
  participant L@{
    "type" : "collections"
  }
  O->>B: a
  B->>C: b
  C->>E: c
  E->>D: d
  D->>Q: e
  Q->>L: f`,
    boxes: [
      ['O', 'Owner'],
      ['B', 'Edge'],
      ['C', 'C'],
      ['E', 'E'],
      ['D', 'The DB'],
      ['Q', 'Q'],
      ['L', 'L'],
    ],
    messages: [
      ['O', 'B', 'a'],
      ['B', 'C', 'b'],
      ['C', 'E', 'c'],
      ['E', 'D', 'd'],
      ['D', 'Q', 'e'],
      ['Q', 'L', 'f'],
    ],
    unnamedBelow: ['D', 'Q'],
  },
  {
    name: 'ids with dashes, spaces, umlauts, dots and digits',
    source: `sequenceDiagram
  participant web-app
  participant Le Client as Mr Client
  participant 1
  web-app->>Le Client as Mr Client: hi
  Müller->>1: über
  1->>api.example: dots`,
    boxes: [
      ['web-app', 'web-app'],
      ['Le Client as Mr Client', 'Le Client as Mr Client'],
      ['1', '1'],
      ['Müller', 'Müller'],
      ['api.example', 'api.example'],
    ],
    messages: [
      ['web-app', 'Le Client as Mr Client', 'hi'],
      ['Müller', '1', 'über'],
      ['1', 'api.example', 'dots'],
    ],
  },
  {
    name: 'every arrow and activations',
    source: `sequenceDiagram
  A->B: 1
  A-->B: 2
  A->>B: 3
  A-->>B: 4
  A<<->>B: 5
  A<<-->>B: 6
  A-xB: 7
  A--xB: 8
  A-)B: 9
  A--)B: 10
  A-|\\B: 11
  A--|/B: 12
  A//-B: 13
  A->>+B: 14
  B-->>-A: 15
  A->>()B: 16
  A()->>B: 17`,
    boxes: [
      ['A', 'A'],
      ['B', 'B'],
    ],
    messages: Array.from(
      { length: 17 },
      (_, i): ExpectedMessage =>
        i === 14 ? ['B', 'A', '15'] : ['A', 'B', `${i + 1}`],
    ),
  },
  {
    name: 'semicolons, comments, entity codes and wrap',
    source: `sequenceDiagram; A->>B: x; B->>A: y
  %% A->>B: a comment
  A->>B: has #35; and #lt;b#gt; %% no comment here
  A->>B: wrap: a long text
  A->>B:nowrap: a long text
  title: T->>U: no message
  accDescr {
    A->>B: no message
  }
  B->>A: cut # here; A->>B: no message`,
    boxes: [
      ['A', 'A'],
      ['B', 'B'],
    ],
    messages: [
      ['A', 'B', 'x'],
      ['B', 'A', 'y'],
      ['A', 'B', 'has # and <b> %% no comment here'],
      ['A', 'B', 'a long text'],
      ['A', 'B', 'a long text'],
      ['B', 'A', 'cut'],
    ],
  },
  {
    name: 'frames, boxes, notes, created and destroyed participants',
    source: `sequenceDiagram
  loop end of day->>x: y
    A->>B: 1
  end
  box Aqua Group
    participant X
  end
  par a
    A->>X: 2
  and b
    X->>A: 2
  end
  rect rgb(0,255,0)
    Note over A,X: over<br/>two
    note left of A: beside
  end
  opt o
    alt i
      A->>B: 3
    else j
      A->>B: 3
    end
  end
  activate A
  deactivate A
  create actor N as New
  A->>N: born
  destroy N
  N->>A: bye`,
    boxes: [
      ['A', 'A'],
      ['B', 'B'],
      ['X', 'X'],
      ['N', 'New'],
    ],
    messages: [
      ['A', 'B', '1'],
      ['A', 'X', '2'],
      ['X', 'A', '2'],
      ['A', 'B', '3'],
      ['A', 'B', '3'],
      ['A', 'N', 'born'],
      ['N', 'A', 'bye'],
    ],
    notes: [
      [['A', 'X'], 'over two'],
      [['A'], 'beside'],
    ],
  },
  {
    name: 'links and colons in the words',
    source: `sequenceDiagram
  participant Alice
  link Alice: Dash @ https://example.org
  links Alice: {"Wiki": "https://example.org"}
  Alice->>Bob: Hi
  Bob->>Alice: a: b: c -> d`,
    boxes: [
      ['Alice', 'Alice'],
      ['Bob', 'Bob'],
    ],
    messages: [
      ['Alice', 'Bob', 'Hi'],
      ['Bob', 'Alice', 'a: b: c -> d'],
    ],
  },
  {
    name: 'autonumber, line breaks and no words',
    source: `sequenceDiagram
  autonumber 10 5
  A->>B: one<br>two<br/>three
  A->>B:
  autonumber off
  A->>B: last`,
    boxes: [
      ['A', 'A'],
      ['B', 'B'],
    ],
    messages: [
      ['A', 'B', 'one two three'],
      ['A', 'B', ''],
      ['A', 'B', 'last'],
    ],
  },
  {
    name: 'names that start like a keyword',
    source: `sequenceDiagram
  Endpoint->>Loopback: x
  andy->>Optimizer: y
  linker->>noteStore: z
  link->>titleBar: w
  Alternative-->>actorSystem: q`,
    boxes: [
      ['Endpoint', 'Endpoint'],
      ['Loopback', 'Loopback'],
      ['andy', 'andy'],
      ['Optimizer', 'Optimizer'],
      ['linker', 'linker'],
      ['noteStore', 'noteStore'],
      ['link', 'link'],
      ['titleBar', 'titleBar'],
      ['Alternative', 'Alternative'],
      ['actorSystem', 'actorSystem'],
    ],
    messages: [
      ['Endpoint', 'Loopback', 'x'],
      ['andy', 'Optimizer', 'y'],
      ['linker', 'noteStore', 'z'],
      ['link', 'titleBar', 'w'],
      ['Alternative', 'actorSystem', 'q'],
    ],
  },
];

/** The other kinds of diagrams whose boxes are places: each box's group in the SVG has an id made from its own. */
export const BOX_FIXTURE: readonly DiagramFixtureCase[] = [
  {
    name: 'entities of an ER diagram',
    source: `erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ LINE-ITEM : "contains: many"
  p[Person] {
    string name PK "the name"
    int age
  }
  "Delivery Address" }|..|{ CUSTOMER : uses
  p ||--|| p : knows
  bundle one to many version : has
  a.b
  Größe ||--|| x_1 : ""
  c["Two words"] {}
  car 1 to zero or more person : drives
  style p fill:#f9f`,
    boxes: [
      ['CUSTOMER', 'CUSTOMER'],
      ['ORDER', 'ORDER'],
      ['LINE-ITEM', 'LINE-ITEM'],
      ['p', 'Person'],
      ['Delivery Address', 'Delivery Address'],
      ['bundle', 'bundle'],
      ['version', 'version'],
      ['a.b', 'a.b'],
      ['Größe', 'Größe'],
      ['x_1', 'x_1'],
      ['c', 'Two words'],
      ['car', 'car'],
      ['person', 'person'],
    ],
  },
  {
    name: 'people, systems and containers of a C4 diagram',
    source: `C4Container
  title Person(no, "no box")
  Person(owner, "Owner, the one", "reviews")
  Enterprise_Boundary(e1, "Ent") {
    System_Boundary(cb, "changebook") {
      Container(web-app, "Web", "Angular", "shows")
      ContainerDb(store, "Store", "files", "keeps")
    }
  }
  System_Ext(agent, "Agent")
  Rel(owner, web-app, "comments")`,
    boxes: [
      ['owner', 'Owner, the one'],
      ['web-app', 'Web'],
      ['store', 'Store'],
      ['agent', 'Agent'],
    ],
  },
  {
    name: 'services of an architecture diagram',
    source: `architecture-beta
  group api(cloud)[API]
  service db(database)[Database] in api
  service disk-1(disk)[Storage]
  service bare
  junction j1
  db:L -- R:disk-1
  disk-1:T -- B:j1`,
    boxes: [
      ['db', 'Database'],
      ['disk-1', 'Storage'],
      ['bare', 'bare'],
    ],
  },
  {
    name: 'requirements and elements',
    source: `requirementDiagram
  functionalRequirement test_req {
    id: 1
    text: "requirement no { such box"
  }
  performanceRequirement "two words" {
    id: 1.2
  }
  element test_entity:::x {
    type: simulation
  }
  test_entity - satisfies -> test_req
  classDef x fill:#f9f`,
    boxes: [
      ['test_req', 'test_req'],
      ['two words', 'two words'],
      ['test_entity', 'test_entity'],
    ],
  },
  {
    name: 'columns and cards of a kanban board',
    source: `kanban
  todo[Todo]
    t1[Write the plan]
    [no id]
    just words
  %% a comment
  Done
    t2[Read]@{ assigned: 'x' }
    t3(("round"))
    t 4[spaced]`,
    boxes: [
      ['todo', 'Todo'],
      ['t1', 'Write the plan'],
      ['no id', 'no id'],
      ['just words', 'just words'],
      ['Done', 'Done'],
      ['t2', 'Read'],
      ['t3', 'round'],
      ['t 4', 'spaced'],
    ],
  },
  {
    name: 'blocks and composite blocks',
    source: `block-beta
  columns 3
  a["A label"] b:2
  block:grp
    c d(("D"))
  end
  block
    inner
  end
  block:g2:2
    columns 1
    x["X"]
  end
  space e space:2
  arr<["Label"]>(down)
  a --> c
  d -- "txt" --> f["F"]
  a_b["B b"] --> ü
  style a fill:#969`,
    boxes: [
      ['a', 'A label'],
      ['b', 'b'],
      ['grp', 'grp'],
      ['c', 'c'],
      ['d', 'D'],
      ['inner', 'inner'],
      ['g2', 'g2'],
      ['x', 'X'],
      ['e', 'e'],
      ['arr', 'Label'],
      ['f', 'F'],
      ['a_b', 'B b'],
      ['ü', 'ü'],
    ],
  },
];

/** Every diagram of the fixture. */
export const DIAGRAM_FIXTURE: readonly DiagramFixtureCase[] = [
  ...SEQUENCE_FIXTURE,
  ...BOX_FIXTURE,
];
