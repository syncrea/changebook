import type { Thread } from '@changebook/format/contract';

/** How a pin looks: an open thread (pencil), only drafts (dashed), only resolved ones (quiet, a check). */
export type PinTone = 'open' | 'draft' | 'done';

/** The tone of a pin over its threads: an open sent thread wins, then drafts, then resolved ones. */
export const pinTone = (threads: readonly Thread[]): PinTone =>
  threads.some((t) => t.state === 'open' && !t.draft)
    ? 'open'
    : threads.some((t) => t.draft)
      ? 'draft'
      : 'done';

/**
 * The colours of a pin per tone (DESIGN.md "Pins"), for comment mode's pins and the pins a diff draws itself for
 * its docked threads.
 */
export const PIN_TONES: Readonly<Record<PinTone, string>> = {
  open: 'border-0 bg-pencil text-paper shadow-pin',
  draft: 'border-[1.5px] border-dashed border-pencil bg-paper text-pencil-text',
  done: 'border-0 bg-paper text-mist ring-1 ring-edge',
};
