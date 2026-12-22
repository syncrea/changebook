import {
  encodeNode,
  formatPart,
  SEQUENCE_DIAGRAM,
  type Diagram,
} from '@changebook/format';

/**
 * Finds the parts of a diagram in Mermaid's SVG and marks them as comment targets (add-rows-and-diagram-parts D5).
 * It works on the sanitized SVG before it is on the page, so nothing here asks for a layout; {@link fitAreas} does
 * that once it is drawn.
 */

/** On the second handle of a part (a participant's lower box): it picks the part, but has no pin and no Tab stop. */
const TWIN = 'data-cb-twin';
/** Mermaid's names of a sequence diagram's parts: read here, then removed. */
const NAMES = ['data-et', 'data-id', 'data-from', 'data-to'] as const;
/** The rectangle of a message or note that comment mode outlines and tints (styles.css). */
const AREA = 'cb-area';
/** The invisible rectangle behind a participant drawn as a figure (an actor, a database), whose lines are thin. */
const HIT = 'cb-hit';
/** How far the area of a message reaches below its arrow, and above one without words. */
const BELOW_ARROW = 6;
const ABOVE_BARE_ARROW = 5;
const SVG = 'http://www.w3.org/2000/svg';

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * How Mermaid names a box's group per diagram type (Mermaid 12.2, pinned; `mermaid.spec.ts` renders a fixture of
 * every type and fails when an update changes these). `prefix` is the SVG's own id, which starts every other one:
 * matched whole, so that `app` is not found in `…-web-app`.
 */
const boxPattern = (
  type: string,
  prefix: string,
  id: string,
): RegExp | undefined => {
  const name = escapeRegExp(id);
  const start = `^${escapeRegExp(prefix)}-`;
  switch (type) {
    case 'flowchart':
    case 'graph':
      return new RegExp(`(?:^|-)flowchart-${name}-\\d+$`);
    case 'classDiagram':
      return new RegExp(`(?:^|-)classId-${name}-\\d+$`);
    case 'stateDiagram':
    case 'stateDiagram-v2':
      return new RegExp(`(?:^|-)state-${name}-\\d+$`);
    case 'erDiagram':
      return new RegExp(`${start}entity-${name}-\\d+$`);
    case 'architecture-beta':
      return new RegExp(`${start}service-${name}$`);
    default:
      return new RegExp(`${start}${name}$`);
  }
};

/** The upper boxes of a sequence diagram's participants, by id. */
const findParticipants = (
  root: ParentNode,
  diagram: Diagram,
): ReadonlyMap<string, Element> => {
  const groups = Array.from(root.querySelectorAll('[data-et="participant"]'));
  return new Map(
    diagram.nodes.flatMap((node) => {
      const found = groups.filter((g) => g.getAttribute('data-id') === node.id);
      return found.length === 1 && found[0] !== undefined
        ? [[node.id, found[0]] as const]
        : [];
    }),
  );
};

/** Finds the SVG group of each box of a diagram by its id: box id → element. */
export const findNodes = (
  root: ParentNode,
  diagram: Diagram,
): ReadonlyMap<string, Element> => {
  if (!diagram.commentable) return new Map();
  if (diagram.type === SEQUENCE_DIAGRAM) return findParticipants(root, diagram);
  const prefix = root.querySelector('svg')?.id ?? '';
  const groups = Array.from(root.querySelectorAll('g[id]'));
  return new Map(
    diagram.nodes.flatMap((node) => {
      const pattern = boxPattern(diagram.type, prefix, node.id);
      const group = groups.find((g) => pattern?.test(g.id) === true);
      return group === undefined ? [] : [[node.id, group] as const];
    }),
  );
};

/** The reference of a diagram's box: `<place>/<id>`, the id percent-encoded (D6). */
export const nodeTarget = (place: string, id: string): string =>
  `${place}/${encodeNode(id)}`;

/** A line break between the lines of words of one part (a `<text>` each), so that they do not run together in a quote. */
const breakLines = (group: Element): void => {
  for (const line of Array.from(group.querySelectorAll('text')).slice(0, -1))
    line.after('\n');
};

/** Puts `elements` into each other's places, so that the document (and the Tab key) has them in the given order. */
const reorder = (elements: readonly Element[]): void => {
  const slots = elements
    .map((element) => {
      const slot = element.ownerDocument.createComment('');
      return { element, slot };
    })
    .sort((a, b) =>
      a.element.compareDocumentPosition(b.element) &
      Node.DOCUMENT_POSITION_FOLLOWING
        ? -1
        : 1,
    )
    .map(({ element, slot }) => {
      element.replaceWith(slot);
      return slot;
    });
  elements.forEach((element, i) => slots[i]?.replaceWith(element));
};

/**
 * Marks the participants: the upper box is the target. The lower box, where Mermaid names it, is its second handle
 * and moves behind everything else in the document, so that looking a reference up finds the upper one first.
 * Mermaid draws the upper boxes from right to left; they are put in reading order.
 */
const markParticipants = (
  svg: Element,
  diagram: Diagram,
  place: string,
): void => {
  const boxes = findParticipants(svg, diagram);
  reorder([...boxes.values()]);
  const below = Array.from(svg.querySelectorAll('.actor-bottom[name]'));
  for (const [id, box] of boxes) {
    const target = nodeTarget(place, id);
    box.setAttribute('data-cb-target', target);
    breakLines(box);
    const lower = below.filter((b) => b.getAttribute('name') === id);
    const [named] = lower;
    if (lower.length !== 1 || named === undefined) continue;
    const twin = named.localName === 'g' ? named : named.parentElement;
    if (twin === null || twin.localName !== 'g') continue;
    twin.setAttribute('data-cb-target', target);
    twin.setAttribute(TWIN, '');
    breakLines(twin);
    svg.append(twin);
  }
};

/** A number attribute of an SVG element. */
const num = (element: Element, name: string): number =>
  Number(element.getAttribute(name) ?? 0);

/** The points an arrow goes through: the ends of its line, or of its curve with the middle one (a message to oneself). */
const arrowPoints = (
  arrow: Element,
): readonly (readonly [x: number, y: number])[] => {
  if (arrow.localName === 'line')
    return [
      [num(arrow, 'x1'), num(arrow, 'y1')],
      [num(arrow, 'x2'), num(arrow, 'y2')],
    ];
  const d = arrow.getAttribute('d') ?? '';
  const numbers = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const points = Array.from(
    { length: Math.floor(numbers.length / 2) },
    (_, i) => [numbers[2 * i] ?? 0, numbers[2 * i + 1] ?? 0] as const,
  );
  const [a, b, c, e] = points;
  if (!/^[^A-Z]*M[^A-Z]*C[^A-Z]*$/i.test(d) || !a || !b || !c || !e)
    return points;
  const middle = (i: 0 | 1): number => (a[i] + 3 * b[i] + 3 * c[i] + e[i]) / 8;
  return [a, [middle(0), middle(1)], e];
};

/** The invisible rectangle around a message's words and arrow, from the numbers Mermaid wrote. */
const areaOf = (
  arrow: Element,
  words: readonly Element[],
): Element | undefined => {
  const points = arrowPoints(arrow);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs) - 4;
  const right = Math.max(...xs) + 4;
  const top =
    words.length === 0
      ? Math.min(...ys) - ABOVE_BARE_ARROW
      : Math.min(...ys, ...words.map((text) => num(text, 'y')));
  const bottom = Math.max(...ys) + BELOW_ARROW;
  if (![left, right, top, bottom].every(Number.isFinite)) return undefined;
  const area = arrow.ownerDocument.createElementNS(SVG, 'rect');
  for (const [name, value] of [
    ['class', AREA],
    ['x', left],
    ['y', top],
    ['width', right - left],
    ['height', bottom - top],
    ['rx', 4],
    ['fill', 'none'],
    ['pointer-events', 'all'],
  ] as const)
    area.setAttribute(name, String(value));
  return area;
};

/** A message without words is drawn with an invisible character. */
const isBlank = (text: Element): boolean =>
  (text.textContent ?? '').replace(/[\s\u200B\uFEFF]/g, '') === '';

/** The words drawn before an arrow: one `<text>` per line. */
const wordsOf = (arrow: Element): readonly Element[] => {
  const words: Element[] = [];
  for (
    let at = arrow.previousElementSibling;
    at?.classList.contains('messageText') === true;
    at = at.previousElementSibling
  )
    if (!isBlank(at)) words.unshift(at);
  return words;
};

/** What `autonumber` draws after an arrow: a line of no length with the circle, and the number. */
const numberOf = (arrow: Element): readonly Element[] => {
  const circle = arrow.nextElementSibling;
  const number = circle?.nextElementSibling;
  return circle?.localName === 'line' &&
    number?.classList.contains('sequenceNumber') === true
    ? [circle, number]
    : [];
};

/**
 * Marks the messages, only when the drawing and the format agree on their number and on both ends of every one:
 * a comment never lands on a wrong message. Each gets a group around its area, its words, its arrow and its number.
 */
const markMessages = (
  svg: Element,
  { messages }: Diagram,
  place: string,
): void => {
  const arrows = Array.from(svg.querySelectorAll('[data-et="message"]'));
  if (
    arrows.length !== messages.length ||
    !messages.every(
      (message, i) =>
        arrows[i]?.getAttribute('data-from') === message.from &&
        arrows[i]?.getAttribute('data-to') === message.to,
    )
  )
    return;
  messages.forEach((message, i) => {
    const arrow = arrows[i];
    if (arrow === undefined) return;
    const words = wordsOf(arrow);
    const area = areaOf(arrow, words);
    const group = arrow.ownerDocument.createElementNS(SVG, 'g');
    group.setAttribute('class', 'cb-part');
    group.setAttribute(
      'data-cb-target',
      `${place}${formatPart({ kind: 'message', n: message.n })}`,
    );
    const numbered = numberOf(arrow);
    (words[0] ?? arrow).before(group);
    group.append(
      ...(area === undefined ? [] : [area]),
      ...words,
      arrow,
      ...numbered,
    );
    breakLines(group);
  });
};

/**
 * Marks the notes by the same rule, by number, and moves each between the messages above and below it: Mermaid draws
 * all notes first, and the Tab key goes from top to bottom.
 */
const markNotes = (svg: Element, { notes }: Diagram, place: string): void => {
  const groups = Array.from(svg.querySelectorAll('[data-et="note"]'));
  if (groups.length !== notes.length) return;
  const messages = Array.from(svg.querySelectorAll('.cb-part')).map(
    (group) => ({
      group,
      y: num(group.querySelector(`.${AREA}`) ?? group, 'y'),
    }),
  );
  notes.forEach((note, i) => {
    const group = groups[i];
    const box = group?.querySelector('rect');
    if (group === undefined || box == null) return;
    box.classList.add(AREA);
    group.classList.add('cb-part');
    group.setAttribute(
      'data-cb-target',
      `${place}${formatPart({ kind: 'note', n: note.n })}`,
    );
    breakLines(group);
    const below = messages.find(({ y }) => y > num(box, 'y'));
    if (below !== undefined) below.group.before(group);
    else messages.at(-1)?.group.parentElement?.append(group);
  });
};

/** Marks the participants, messages and notes of a sequence diagram. */
export const markSequence = (
  root: ParentNode,
  diagram: Diagram,
  place: string,
): void => {
  const svg = root.querySelector('svg');
  if (svg === null) return;
  markMessages(svg, diagram, place);
  markNotes(svg, diagram, place);
  markParticipants(svg, diagram, place);
};

/** Removes Mermaid's own names of the parts once they are read; only the web's marks stay. */
export const removeNames = (root: ParentNode): void => {
  for (const element of root.querySelectorAll(
    NAMES.map((name) => `[${name}]`).join(', '),
  ))
    for (const name of NAMES) element.removeAttribute(name);
};

/** Puts a rectangle that can be hit behind every participant drawn as a figure, both of its boxes. */
const fillFigures = (root: ParentNode): void => {
  for (const figure of root.querySelectorAll<SVGGElement>(
    '.actor-man[data-cb-target]',
  )) {
    if (figure.querySelector(`:scope > .${HIT}`) !== null) continue;
    const box = figure.getBBox();
    if (box.width === 0) continue;
    const hit = figure.ownerDocument.createElementNS(SVG, 'rect');
    for (const [name, value] of [
      ['class', HIT],
      ['x', box.x],
      ['y', box.y],
      ['width', box.width],
      ['height', box.height],
      ['rx', 4],
      ['fill', 'none'],
      ['stroke', 'none'],
      ['pointer-events', 'all'],
    ] as const)
      hit.setAttribute(name, String(value));
    figure.prepend(hit);
  }
};

/**
 * Widens the areas of messages whose words are wider than their arrow (a message to oneself), once the SVG is on the
 * page and the browser knows how wide words are; and makes figures of participants easy to hit.
 */
export const fitAreas = (root: ParentNode): void => {
  fillFigures(root);
  for (const area of root.querySelectorAll<SVGRectElement>(
    `.cb-part > .${AREA}`,
  )) {
    const words = Array.from(
      area.parentElement?.querySelectorAll<SVGTextElement>(
        ':scope > .messageText',
      ) ?? [],
    );
    if (words.length === 0) continue;
    const boxes = words.map((text) => text.getBBox());
    if (boxes.some((box) => box.width === 0)) continue;
    const x = num(area, 'x');
    const right = x + num(area, 'width');
    const from = Math.min(x, ...boxes.map((box) => box.x - 4));
    const to = Math.max(right, ...boxes.map((box) => box.x + box.width + 4));
    area.setAttribute('x', String(from));
    area.setAttribute('width', String(to - from));
  }
};

/** Takes the marks of comment targets out of a copy of a diagram (the figure viewer). */
export const unmarkDiagram = (root: ParentNode): void => {
  for (const hit of root.querySelectorAll(`.${HIT}`)) hit.remove();
  for (const area of root.querySelectorAll(`.${AREA}`))
    if (area.classList.length === 1) area.remove();
    else area.classList.remove(AREA);
  for (const element of root.querySelectorAll('[data-cb-target]')) {
    for (const name of ['data-cb-target', 'data-cb-label', TWIN])
      element.removeAttribute(name);
    element.classList.remove('cb-part');
  }
};
