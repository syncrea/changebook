import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Phase } from '@changebook/format';
import type { BundleStatus } from '@changebook/format/contract';

import { approveLabel, ChangeHeaderComponent } from './change-header.component';

const render = (
  status: BundleStatus,
  phase: Phase,
  latestPhase: Phase,
  approved = false,
): HTMLElement => {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ChangeHeaderComponent);
  const set = fixture.componentRef.setInput.bind(fixture.componentRef);
  set('bundleId', 'greet-shout');
  set('title', 'Shout the greeting');
  set('status', status);
  set('phase', phase);
  set('latestPhase', latestPhase);
  set('facts', {
    author: 'claude',
    repo: 'hello',
    branch: null,
    additions: 20,
    deletions: 0,
    openThreads: 0,
  });
  set('version', 1);
  set('latest', 1);
  set('versions', []);
  set('approved', approved);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
};

const text = (element: Element | null | undefined): string =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('the change header', () => {
  it('shows a plan waiting for review as "Plan", "In review", with "Approve plan"', () => {
    const element = render('in-review', 'plan', 'plan');
    expect(text(element.querySelector('app-phase-chip'))).toBe('Plan');
    expect(text(element.querySelector('app-status-chip'))).toBe('In review');
    expect([...element.querySelectorAll('button')].map(text)).toContain(
      'Approve plan',
    );
  });

  it('shows the build after an approved plan as "Change"', () => {
    const element = render('in-review', 'build', 'build');
    expect(text(element.querySelector('app-phase-chip'))).toBe('Change');
    expect([...element.querySelectorAll('button')].map(text)).toContain(
      'Approve',
    );
  });

  it('names the Approve button by the phase and the verdict', () => {
    expect(approveLabel('plan', false)).toBe('Approve plan');
    expect(approveLabel('plan', true)).toBe('Plan approved');
    expect(approveLabel('build', false)).toBe('Approve');
    expect(approveLabel('build', true)).toBe('Approved');
    const element = render('approved', 'plan', 'plan', true);
    expect(text(element.querySelector('app-status-chip'))).toBe(
      'Plan approved',
    );
  });
});
