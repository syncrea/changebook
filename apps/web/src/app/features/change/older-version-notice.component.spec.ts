import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { OlderVersionNoticeComponent } from './older-version-notice.component';

describe('the older-version notice', () => {
  it('says which version is the latest and links to it and to what changed since', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(OlderVersionNoticeComponent);
    fixture.componentRef.setInput('bundleId', 'hello-name');
    fixture.componentRef.setInput('version', 1);
    fixture.componentRef.setInput('latest', 3);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent?.replace(/\s+/g, ' ')).toContain(
      'This is v1. v3 is the latest.',
    );
    const links = [...element.querySelectorAll('a')].map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['Go to v3', '/c/hello-name/v/3'],
      ['What changed', '/c/hello-name/compare/1/3'],
    ]);
  });
});
