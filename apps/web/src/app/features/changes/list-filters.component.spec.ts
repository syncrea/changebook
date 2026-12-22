import { TestBed } from '@angular/core/testing';

import { filtersOf } from '../../data/change-list';
import { ListFiltersComponent } from './list-filters.component';

describe('the filters of the list', () => {
  it('show the repository of the URL, also when its option comes later', () => {
    const fixture = TestBed.createComponent(ListFiltersComponent);
    const select = (): HTMLSelectElement | null =>
      (fixture.nativeElement as HTMLElement).querySelector('select');
    fixture.componentRef.setInput('filters', filtersOf({ repo: 'hello' }));
    fixture.componentRef.setInput('repos', []);
    fixture.detectChanges();
    fixture.componentRef.setInput('repos', ['bye', 'hello']);
    fixture.detectChanges();
    expect(select()?.value).toBe('hello');

    fixture.componentRef.setInput('filters', filtersOf({}));
    fixture.detectChanges();
    expect(select()?.value).toBe('');
  });
});
