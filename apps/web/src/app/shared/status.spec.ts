import { PHASE_LABELS, STATUS_LABELS, STATUSES, statusLabel } from './status';

describe('the status of a change', () => {
  it("reads a plan's verdicts as a plan's and every other status as before", () => {
    expect(statusLabel('approved', 'plan')).toBe('Plan approved');
    expect(statusLabel('changes-requested', 'plan')).toBe(
      'Plan · changes requested',
    );
    expect(statusLabel('in-review', 'plan')).toBe('In review');
    for (const status of STATUSES)
      expect(statusLabel(status)).toBe(STATUS_LABELS[status]);
    expect(PHASE_LABELS).toEqual({ plan: 'Plan', build: 'Change' });
  });
});
