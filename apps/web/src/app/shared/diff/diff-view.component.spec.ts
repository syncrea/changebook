import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { parsePatch, type PatchFile } from '@changebook/format';

import type { LinePick } from './diff-lines.component';
import { DiffViewComponent } from './diff-view.component';

const HOSTILE = '<img src=x onerror="window.hacked=1">';
const file = parsePatch(`diff --git a/page.html b/page.html
index 1111111..2222222 100644
--- a/page.html
+++ b/page.html
@@ -1,2 +1,2 @@
 <p>keep</p>
-<p>old</p>
+${HOSTILE}
`).files[0] as PatchFile;

@Component({
  imports: [DiffViewComponent],
  template: `<app-diff-view
    [file]="file"
    [contents]="{
      before: ['<p>keep</p>', '<p>old</p>'],
      after: ['<p>keep</p>', hostile],
    }"
    (linePick)="picks.push($event)"
  />`,
})
class HostComponent {
  readonly file = file;
  readonly hostile = HOSTILE;
  readonly picks: LinePick[] = [];
}

const render = async () => {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  // Colours load lazily; wait for them to reach the rows.
  await new Promise((resolve) => setTimeout(resolve, 50));
  fixture.detectChanges();
  return fixture;
};

describe('the diff view', () => {
  it('shows code from a bundle as text, coloured or not, never as markup', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('img')).toBeNull();
    const row = root.querySelector('[data-cb-target="patch:page.html#L2"]');
    expect(row?.textContent).toContain(HOSTILE);
    expect(
      (window as unknown as Record<string, unknown>)['hacked'],
    ).toBeUndefined();
  });

  it('marks every line as a comment target on its side', async () => {
    const fixture = await render();
    const targets = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '[data-cb-target]',
      ),
    ].map((row) => row.getAttribute('data-cb-target'));
    expect(targets).toEqual([
      'patch:page.html#L1',
      'patch:page.html#old-L2',
      'patch:page.html#L2',
    ]);
  });

  it('picks a line from a click on its number, with Shift held for a range', async () => {
    const fixture = await render();
    const number = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('[data-ln="old:2"]');
    number?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, shiftKey: true }),
    );
    const picks = fixture.componentInstance.picks;
    expect(picks.map((p) => [p.side, p.line, p.event.shiftKey])).toEqual([
      ['old', 2, true],
    ]);
  });
});
