import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import {
  ReviewDialogComponent,
  verdictsOf,
  type ReviewData,
} from './review-dialog.component';

const open = (data: ReviewData): HTMLElement => {
  TestBed.configureTestingModule({
    providers: [
      { provide: DialogRef, useValue: { close: vi.fn() } },
      { provide: DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(ReviewDialogComponent);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
};

const verdicts = (element: HTMLElement): string[][] =>
  [...element.querySelectorAll('fieldset label')].map((label) =>
    [...label.querySelectorAll('span span')].map(
      (span) => span.textContent?.trim() ?? '',
    ),
  );

describe('the review dialog', () => {
  it('offers a plan\'s verdicts on a plan version: "Approve plan" lets the agent build it', () => {
    const element = open({
      version: 1,
      phase: 'plan',
      drafts: [],
      verdict: 'approve',
    });
    expect(verdicts(element)).toEqual([
      [
        'Request changes',
        'The agent revises the plan and publishes the next version.',
      ],
      ['Approve plan', 'The agent may build it; comments go along as notes.'],
      ['Comment only', 'Send the comments without a verdict.'],
    ]);
    expect(
      element.querySelector('button[type="submit"]')?.textContent?.trim(),
    ).toBe('Approve plan v1');
  });

  it('keeps the verdicts of a build as they were', () => {
    expect(verdictsOf('build').map((v) => v.label)).toEqual([
      'Request changes',
      'Approve',
      'Comment only',
    ]);
    expect(verdictsOf()).toEqual(verdictsOf('build'));
    const element = open({ version: 2, drafts: [], verdict: 'approve' });
    expect(verdicts(element)[1]?.[0]).toBe('Approve');
  });
});
