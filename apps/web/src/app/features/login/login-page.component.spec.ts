import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { MOCK_SERVER, provideMockApi } from '../../data/mock/mock-api';
import { LoginPageComponent } from './login-page.component';

describe('the login page with a one-time code', () => {
  const open = async (url: string, codes: readonly string[]) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'login', component: LoginPageComponent },
            { path: '**', children: [] },
          ],
          withComponentInputBinding(),
        ),
        ...provideMockApi(),
      ],
    });
    for (const code of codes) TestBed.inject(MOCK_SERVER).loginCodes.add(code);
    const replaced: string[] = [];
    vi.spyOn(history, 'replaceState').mockImplementation((_, __, to) => {
      replaced.push(String(to));
    });
    const harness = await RouterTestingHarness.create(url);
    return { harness, replaced };
  };

  it('takes the code out of the address bar, logs in with it and opens the page asked for', async () => {
    const { replaced } = await open(
      '/login?code=cbl_once&next=%2Fc%2Fhello-name',
      ['cbl_once'],
    );
    await vi.waitFor(() =>
      expect(TestBed.inject(Router).url).toBe('/c/hello-name'),
    );
    expect(replaced).toHaveLength(1);
    expect(replaced[0]).not.toContain('cbl_once');
    expect(TestBed.inject(MOCK_SERVER).loginCodes.size).toBe(0);
  });

  it('says a used code was refused and keeps the passphrase form', async () => {
    const { harness } = await open('/login?code=cbl_used', []);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain(
        'changebook open',
      );
    });
    expect(TestBed.inject(MOCK_SERVER).signedIn).toBe(false);
    expect(harness.routeNativeElement?.querySelector('input')).not.toBeNull();
  });
});
