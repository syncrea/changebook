import { underTitle } from './changelog-dialog.component';

describe('the changelog under the dialog title', () => {
  it('takes every heading one level down and leaves the rest', () => {
    expect(
      underTitle('## v1.0.0 — 2026-12-17\n\n### New\n\n- **Bold** #tag\n'),
    ).toBe('### v1.0.0 — 2026-12-17\n\n#### New\n\n- **Bold** #tag\n');
  });
});
