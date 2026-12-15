import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { provideMockApi } from '../../data/mock/mock-api';
import { ComparePageComponent } from './compare-page.component';

describe('the compare page', () => {
  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [{ path: 'c/:id/compare/:a/:b', component: ComparePageComponent }],
          withComponentInputBinding(),
        ),
        ...provideMockApi({ signedIn: true }),
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    const text = (): string =>
      (harness.routeNativeElement?.textContent ?? '').replace(/\s+/g, ' ');
    return { harness, text };
  };

  it('shows what a round of feedback changed: the note, the answered thread, the file and the new paragraph', async () => {
    const { harness, text } = await open('/c/hello-name/compare/1/2');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(text()).toContain(
        'An empty name falls back to the world as well.',
      );
    });
    expect(text()).toContain(
      'Should an empty name fall back to the world too?',
    );
    expect(text()).toContain(
      'Done: an empty name falls back too (the fallback).',
    );
    expect(text()).toContain('src/greet.ts');
    expect(text()).toContain('New paragraph');
    const fallback = [
      ...(harness.routeNativeElement?.querySelectorAll('a') ?? []),
    ].find((a) => a.textContent?.trim() === 'the fallback');
    expect(fallback?.getAttribute('href')).toBe(
      '/c/hello-name/v/2?tab=changes&at=patch:src%2Fgreet.ts%23L2',
    );
  });

  it('offers the other way round when the versions come in the wrong order', async () => {
    const { harness, text } = await open('/c/hello-name/compare/2/1');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(text()).toContain('v2 is not older than v1.');
    });
    expect(text()).toContain('Compare v1 with v2');
  });
});
