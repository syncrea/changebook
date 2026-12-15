import type { Option, VersionIndex } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { parsedOf } from '../../data/references';
import { openDecisions, placedTarget } from '../../data/threads.store';
import { targetLabel } from '../../shared/comments/labels';

/** A thread as the Feedback list shows it: where it sits, in words. */
export interface FeedbackItem {
  readonly thread: Thread;
  readonly where: string;
}

/** The threads of one place: the change, a step, a file, a spec or an OpenSpec document, or "Outdated". */
export interface FeedbackGroup {
  readonly key: string;
  readonly title: string;
  /** The title is an address (a path), set in mono. */
  readonly mono: boolean;
  readonly items: readonly FeedbackItem[];
}

interface Place {
  readonly key: string;
  readonly title: string;
  readonly mono: boolean;
  /** Where the place comes in the list: the change, the steps, the files, the spec, the documents. */
  readonly order: number;
}

const placeOf = (ref: string, index: VersionIndex | null): Place => {
  const parsed = parsedOf(ref);
  switch (parsed?.kind) {
    case 'walk': {
      const steps = index?.walkthrough?.steps ?? [];
      const at = steps.findIndex((s) => s.slug === parsed.step);
      const step = steps[at];
      return {
        key: `walk:${parsed.step}`,
        title:
          step === undefined
            ? `Walkthrough · ${parsed.step}`
            : step.heading === ''
              ? 'Walkthrough · Intro'
              : `Step ${at} · ${step.heading}`,
        mono: false,
        order: 1000 + Math.max(at, 0),
      };
    }
    case 'patch':
    case 'code': {
      const at = (index?.files ?? []).findIndex((f) => f.path === parsed.path);
      return {
        key: `file:${parsed.path}`,
        title: parsed.path,
        mono: true,
        order: 2000 + (at === -1 ? 999 : at),
      };
    }
    case 'spec':
      return {
        key: `spec:${parsed.capability}`,
        title: `Spec · ${parsed.capability}`,
        mono: false,
        order: 3000,
      };
    case 'openspec':
      return {
        key: `openspec:${parsed.document}`,
        title: `${parsed.document[0]?.toUpperCase()}${parsed.document.slice(1)}`,
        mono: false,
        order: 4000,
      };
    case 'asset':
      return {
        key: `asset:${parsed.path}`,
        title: parsed.path,
        mono: true,
        order: 5000,
      };
    default:
      return { key: 'bundle', title: 'The change', mono: false, order: 0 };
  }
};

/**
 * The Feedback tab's list (add-web D9): every thread of the version shown grouped by its place in this version
 * (the change, steps in order, files in the patch's order, the spec, the OpenSpec documents), each group in the
 * threads' order, and last "Outdated": threads whose place is gone, named by where they were made. Resolved
 * threads only with `showResolved`.
 */
export const feedbackGroups = (
  threads: readonly Thread[],
  index: VersionIndex | null,
  showResolved: boolean,
): readonly FeedbackGroup[] => {
  const shown = threads.filter((t) => showResolved || t.state === 'open');
  const places = new Map<string, Place & { items: FeedbackItem[] }>();
  const outdated: FeedbackItem[] = [];
  for (const thread of shown) {
    if (thread.placement.result === 'outdated') {
      outdated.push({
        thread,
        where: `${targetLabel(thread.anchor.target)} in v${thread.anchor.version}`,
      });
      continue;
    }
    const ref = placedTarget(thread);
    const place = placeOf(ref, index);
    const group = places.get(place.key) ?? { ...place, items: [] };
    group.items.push({ thread, where: targetLabel(ref, index) });
    places.set(place.key, group);
  }
  const groups: FeedbackGroup[] = [...places.values()]
    .sort((a, b) => a.order - b.order)
    .map(({ key, title, mono, items }) => ({ key, title, mono, items }));
  if (outdated.length > 0)
    groups.push({
      key: 'outdated',
      title: 'Outdated',
      mono: false,
      items: outdated,
    });
  return groups;
};

/** An open decision as the Feedback tab lists it (add-list-items-and-quick-decisions D11). */
export interface DecisionRow {
  /** The target that asks; a row jumps to its control. */
  readonly ref: string;
  readonly where: string;
  /** What is asked: the target's text. */
  readonly question: string;
  readonly options: readonly Option[];
}

const QUESTION = 160;

/** The open decisions of the version shown, in the index's order: the Feedback tab's first group. */
export const decisionRows = (
  index: VersionIndex | null,
  threads: readonly Thread[],
): readonly DecisionRow[] =>
  openDecisions(index, threads).map((target) => ({
    ref: target.ref,
    where: targetLabel(target.ref, index),
    question:
      target.text.length > QUESTION
        ? `${target.text.slice(0, QUESTION - 1).trimEnd()}…`
        : target.text,
    options: target.options ?? [],
  }));
