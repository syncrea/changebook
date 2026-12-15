import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import {
  DeleteChangeDialogComponent,
  deleteSummary,
} from './delete-change-dialog.component';

describe('the delete dialog', () => {
  const open = () => {
    const ref = { close: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogRef, useValue: ref },
        {
          provide: DIALOG_DATA,
          useValue: {
            id: 'hello-name',
            title: 'Greet someone by name',
            versions: 2,
            openThreads: 1,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(DeleteChangeDialogComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const input = element.querySelector('input') as HTMLInputElement;
    const remove = [...element.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Delete'),
    ) as HTMLButtonElement;
    return { fixture, ref, input, remove };
  };

  it('names what goes', () => {
    expect(deleteSummary(2, 1)).toBe('2 versions and 1 open thread');
    expect(deleteSummary(1, 0)).toBe('1 version');
  });

  it('deletes only after the id is typed', async () => {
    const { fixture, ref, input, remove } = open();
    expect(remove.disabled).toBe(true);
    input.value = 'hello-name';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(remove.disabled).toBe(false);
    remove.click();
    await fixture.whenStable();
    expect(ref.close).toHaveBeenCalledWith(true);
  });
});
