import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { BundleSummary } from '@changebook/format/contract';

import { ChangeRowComponent } from './change-row.component';

const summary: BundleSummary = {
  id: 'greet-shout',
  title: 'Shout the greeting',
  summary: 'Loud.',
  repo: { name: 'hello' },
  status: 'in-review',
  latestVersion: 1,
  author: 'claude',
  createdAt: '2026-12-14T10:00:00Z',
  updatedAt: '2026-12-14T10:00:00Z',
  openThreads: 0,
};

const render = (change: BundleSummary): HTMLElement => {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ChangeRowComponent);
  fixture.componentRef.setInput('change', change);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
};

describe('a change in the list', () => {
  it('shows the "Plan" chip beside the status while the latest version is a plan', () => {
    const element = render({ ...summary, phase: 'plan' });
    expect(element.querySelector('app-phase-chip')?.textContent).toContain(
      'Plan',
    );
    expect(element.querySelector('app-status-chip')?.textContent).toContain(
      'In review',
    );
  });

  it('shows no chip for a build, nor for a server that sends no phase', () => {
    expect(
      render({ ...summary, phase: 'build' }).querySelector('app-phase-chip'),
    ).toBeNull();
    TestBed.resetTestingModule();
    expect(render(summary).querySelector('app-phase-chip')).toBeNull();
  });

  it('reads a plan whose changes were requested as such', () => {
    const element = render({
      ...summary,
      phase: 'plan',
      status: 'changes-requested',
    });
    expect(element.querySelector('app-status-chip')?.textContent).toContain(
      'Plan · changes requested',
    );
  });
});
