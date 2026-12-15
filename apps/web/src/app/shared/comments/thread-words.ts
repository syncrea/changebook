import type { Author, Thread } from '@changebook/format/contract';

import { targetLabel } from './labels';

/** The name a thread shows: "You" for the owner (the one person), the token's name for an agent. */
export const whoOf = (author: Author): string =>
  author.kind === 'person' ? 'You' : author.name;

/** The state badge of a thread. */
export interface StateBadge {
  readonly text: string;
  readonly tone: 'draft' | 'open' | 'done';
}

/** Draft (dashed pencil), Open (pencil tint) or Resolved (quiet). */
export const stateBadge = (thread: Thread): StateBadge =>
  thread.draft
    ? { text: 'Draft', tone: 'draft' }
    : thread.state === 'open'
      ? { text: 'Open', tone: 'open' }
      : { text: 'Resolved', tone: 'done' };

/** Where a thread of an earlier version sits in the version shown (add-web D9, "Threads follow the change"). */
export interface PlacementNote {
  readonly text: string;
  /** The target changed since: the earlier text (the snapshot) can be unfolded. */
  readonly was: boolean;
  /** Outdated: its place is gone; it links to the version it was made on. */
  readonly showMade: boolean;
}

const lowerLines = (label: string): string =>
  /^Lines? /.test(label) ? label[0]?.toLowerCase() + label.slice(1) : label;

/** The note of a thread's placement; null for a thread made on the version shown. */
export const placementNote = (thread: Thread): PlacementNote | null => {
  const made = thread.anchor.version;
  if (thread.placement.version === made) return null;
  switch (thread.placement.result) {
    case 'moved':
      return {
        text: `Moved from ${lowerLines(targetLabel(thread.anchor.target))} in v${made}`,
        was: false,
        showMade: false,
      };
    case 'changed':
      return { text: `Changed since v${made}`, was: true, showMade: false };
    case 'outdated':
      return {
        text: `Outdated: its place is gone in v${thread.placement.version}`,
        was: false,
        showMade: true,
      };
    default:
      return { text: `From v${made}`, was: false, showMade: false };
  }
};
