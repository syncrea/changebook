import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { ReferenceService } from './reference.service';

@Component({ template: '' })
class BlankComponent {}

describe('opening references', () => {
  const setUp = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'c/:id/v/:n', component: BlankComponent }]),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    return {
      harness,
      refs: TestBed.inject(ReferenceService),
      location: TestBed.inject(Location),
    };
  };

  it('shows the view a copied URL names: the version and the range in the pane', async () => {
    const { refs, location } = await setUp(
      '/c/hello-name/v/2?ref=patch:src%2Fgreet.ts%23L4-L8',
    );
    expect(refs.ref()).toBe('patch:src/greet.ts#L4-L8');
    expect(refs.tab()).toBe('walkthrough');
    expect(location.path()).toContain('/c/hello-name/v/2');
  });

  it('closes the pane with Back when opening it made the history entry', async () => {
    const { harness, refs, location } = await setUp(
      '/c/hello-name/v/2?tab=changes',
    );
    const back = vi.spyOn(location, 'back');
    refs.open('code:src/greet.ts#L1');
    await harness.fixture.whenStable();
    expect(refs.ref()).toBe('code:src/greet.ts#L1');
    expect(refs.tab()).toBe('changes');
    refs.close();
    expect(back).toHaveBeenCalledOnce();
  });

  it('closes a pane opened by a link in place, and opens a target in its own tab with Ctrl held', async () => {
    const { harness, refs, location } = await setUp(
      '/c/hello-name/v/2?ref=openspec:design%23d1',
    );
    refs.close();
    await harness.fixture.whenStable();
    expect(refs.ref()).toBeNull();
    refs.open('openspec:design#d1', new MouseEvent('click', { ctrlKey: true }));
    await harness.fixture.whenStable();
    expect([refs.tab(), refs.at(), refs.ref()]).toEqual([
      'spec',
      'openspec:design#d1',
      null,
    ]);
    expect(location.path()).toContain('tab=spec');
  });
});
