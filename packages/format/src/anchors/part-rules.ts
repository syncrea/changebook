import type { TableRow } from '../markdown/rows.js';
import type { Diagram, DiagramNode } from '../walkthrough/mermaid.js';
import type { DiagramMessage, DiagramNote } from '../walkthrough/sequence.js';
import type { FollowRules } from './follow.js';

/** The participants of an earlier diagram in a later one: old id → new id, for those that still exist. */
export type NodePairs = ReadonlyMap<string, string>;

/**
 * Pairs the boxes of two diagrams (add-rows-and-diagram-parts D8): by id, and those left over by the name they show,
 * when exactly one on each side shows it.
 */
export const pairNodes = (
  old: readonly DiagramNode[],
  now: readonly DiagramNode[],
): NodePairs => {
  const ids = new Set(now.map((node) => node.id));
  const oldIds = new Set(old.map((node) => node.id));
  const leftOld = old.filter((node) => !ids.has(node.id));
  const leftNow = now.filter((node) => !oldIds.has(node.id));
  const byName = leftOld.flatMap((node): readonly [string, string][] => {
    const same = leftNow.filter((other) => other.label === node.label);
    const [only] = same;
    return only !== undefined &&
      same.length === 1 &&
      leftOld.filter((other) => other.label === node.label).length === 1
      ? [[node.id, only.id]]
      : [];
  });
  return new Map([
    ...old
      .filter((node) => ids.has(node.id))
      .map((node) => [node.id, node.id] as const),
    ...byName,
  ]);
};

/** Rows are equal when all their cells are; a row keeps its name, the first cell. */
export const ROW_RULES: FollowRules<TableRow> = {
  equal: (old, now) => old.text === now.text,
  text: (row) => row.text,
  name: (row) => row.name,
};

type Nodes = Pick<Diagram, 'nodes'>;

/** Messages are equal when their words and both ends are, whatever the ends are called; a changed one keeps an end. */
export const messageRules = (
  old: Nodes,
  now: Nodes,
): FollowRules<DiagramMessage> => {
  const pairs = pairNodes(old.nodes, now.nodes);
  return {
    equal: (was, is) =>
      was.text === is.text &&
      pairs.get(was.from) === is.from &&
      pairs.get(was.to) === is.to,
    text: (message) => message.text,
    related: (was, is) =>
      [was.from, was.to].some((id) => {
        const kept = pairs.get(id);
        return kept !== undefined && (kept === is.from || kept === is.to);
      }),
  };
};

/** Notes are equal when their words and the participants they stand over are. */
export const noteRules = (old: Nodes, now: Nodes): FollowRules<DiagramNote> => {
  const pairs = pairNodes(old.nodes, now.nodes);
  return {
    equal: (was, is) =>
      was.text === is.text &&
      was.over.length === is.over.length &&
      was.over.every((id, i) => pairs.get(id) === is.over[i]),
    text: (note) => note.text,
  };
};
