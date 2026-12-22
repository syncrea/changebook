import { BOX_FIXTURE, SEQUENCE_FIXTURE } from '../testing/diagram-fixture.js';
import {
  boxWord,
  LINKABLE_DIAGRAMS,
  messageText,
  parseDiagram,
} from './mermaid.js';

const sequence = (...lines: readonly string[]) =>
  parseDiagram(['sequenceDiagram', ...lines].join('\n'));
const messages = (...lines: readonly string[]) =>
  sequence(...lines).messages.map((m) => `${m.from}>${m.to}: ${m.text}`);

describe('the parts of a sequence diagram (add-rows-and-diagram-parts D4)', () => {
  it.each(SEQUENCE_FIXTURE)('$name', ({ source, boxes, ...expected }) => {
    const diagram = parseDiagram(source);
    expect(diagram).toMatchObject({
      type: 'sequenceDiagram',
      linkable: false,
      commentable: true,
    });
    expect(diagram.nodes.map((n) => [n.id, n.label])).toEqual(boxes);
    expect(diagram.messages.map((m) => [m.from, m.to, m.text])).toEqual(
      expected.messages,
    );
    expect(diagram.messages.map((m) => m.n)).toEqual(
      expected.messages?.map((_, i) => i + 1),
    );
    expect(diagram.notes.map((n) => [n.over, n.text])).toEqual(
      expected.notes ?? [],
    );
  });

  it('ends a statement at ; and at a comment, not at an entity code', () => {
    expect(messages('A->>B: a #35; b; B->>A: c # d; A->>B: e')).toEqual([
      'A>B: a # b',
      'B>A: c',
    ]);
  });

  it('reads %% as a comment at the start of a line only', () => {
    expect(messages('%% A->>B: x', 'A->>B: 100 %% sure')).toEqual([
      'A>B: 100 %% sure',
    ]);
  });

  it('gives no alias to an id with a space', () => {
    expect(
      sequence('participant Le Client as Mr Client', 'participant C as Client')
        .nodes,
    ).toEqual([
      { id: 'Le Client as Mr Client', label: 'Le Client as Mr Client' },
      { id: 'C', label: 'Client' },
    ]);
  });

  it('knows a participant that is never declared', () => {
    expect(
      sequence('A->>B: x', 'Note over C: y').nodes.map((n) => n.id),
    ).toEqual(['A', 'B', 'C']);
  });

  it('leaves out wrap: and reads <br/> as a space', () => {
    expect(messages('A->>B: wrap: one<br/>two')).toEqual(['A>B: one two']);
  });

  it('takes no words of a frame for a participant (spec "Words of a frame are no participants")', () => {
    expect(
      sequence('loop every minute', 'A->>B: ask', 'end').nodes.map((n) => n.id),
    ).toEqual(['A', 'B']);
  });

  it('counts lines in the source as written, without directives and click lines', () => {
    const diagram = parseDiagram(
      '%%{init: {}}%%\nsequenceDiagram\n  click A "walk:x"\n  A->>B: x\n  Note over A: y',
    );
    expect(diagram.messages[0]?.offset).toBe(3);
    expect(diagram.notes[0]?.offset).toBe(4);
  });

  it('names both ends of a message as they are drawn', () => {
    const diagram = sequence(
      'participant P as login page',
      'P->>A: go',
      'A->>P:',
    );
    expect(diagram.messages.map((m) => messageText(diagram, m))).toEqual([
      'login page → A: go',
      'A → login page',
    ]);
  });
});

describe('the boxes of other diagrams (add-rows-and-diagram-parts D3)', () => {
  it.each(BOX_FIXTURE)('$name', ({ source, boxes }) => {
    const diagram = parseDiagram(source);
    expect(diagram).toMatchObject({
      linkable: false,
      commentable: true,
      messages: [],
      notes: [],
    });
    expect(diagram.nodes.map((n) => [n.id, n.label])).toEqual(boxes);
  });

  it('keeps every linkable kind commentable, and the rest as they were', () => {
    for (const type of LINKABLE_DIAGRAMS)
      expect(parseDiagram(`${type}\n  a --> b`).commentable).toBe(true);
    const pie = parseDiagram('pie\n  "Dogs" : 386');
    expect(pie).toMatchObject({ linkable: false, commentable: false });
    expect(parseDiagram('constructor\n  a').commentable).toBe(false);
  });

  it('calls a box by its kind', () => {
    expect(
      ['sequenceDiagram', 'erDiagram', 'flowchart', 'kanban'].map(boxWord),
    ).toEqual(['participant', 'entity', 'node', 'node']);
  });
});
