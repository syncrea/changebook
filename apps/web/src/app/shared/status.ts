import type { Phase } from '@changebook/format';
import type { BundleStatus } from '@changebook/format/contract';

/** Every status in the order a change moves through them. */
export const STATUSES: readonly BundleStatus[] = [
  'draft',
  'in-review',
  'changes-requested',
  'approved',
  'merged',
  'closed',
];

/** The word of a status (always shown with its colour, never the colour alone). */
export const STATUS_LABELS: Readonly<Record<BundleStatus, string>> = {
  draft: 'Draft',
  'in-review': 'In review',
  'changes-requested': 'Changes requested',
  approved: 'Approved',
  merged: 'Merged',
  closed: 'Closed',
};

/**
 * The word of a status for a change in its phase (add-plan-phase D2): a plan's verdicts read "Plan approved" and
 * "Plan · changes requested"; every other status, and every status of a build, reads as {@link STATUS_LABELS}.
 */
export const statusLabel = (
  status: BundleStatus,
  phase: Phase = 'build',
): string => {
  if (phase === 'plan' && status === 'approved') return 'Plan approved';
  if (phase === 'plan' && status === 'changes-requested')
    return 'Plan · changes requested';
  return STATUS_LABELS[status];
};

/** What a change is called by the phase of its latest version: "Plan" while it is a plan, "Change" after. */
export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  plan: 'Plan',
  build: 'Change',
};

/** The chip's classes per status, from the status tokens: tint fill and dark text; closed a grey outline. */
export const STATUS_CLASSES: Readonly<Record<BundleStatus, string>> = {
  draft: 'bg-draft-tint text-draft-text',
  'in-review': 'bg-review-tint text-review-text',
  'changes-requested': 'bg-changes-tint text-changes-text',
  approved: 'bg-approved-tint text-approved-text',
  merged: 'bg-merged-tint text-merged-text',
  closed: 'bg-closed-tint text-closed-text ring-1 ring-edge ring-inset',
};
