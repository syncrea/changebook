import { TestBed } from '@angular/core/testing';

import { FeedbackBarComponent } from './feedback-bar.component';

describe('the feedback bar', () => {
  const render = (commenting: boolean, drafts: number, openDecisions = 0) => {
    const fixture = TestBed.createComponent(FeedbackBarComponent);
    fixture.componentRef.setInput('commenting', commenting);
    fixture.componentRef.setInput('drafts', drafts);
    fixture.componentRef.setInput('openDecisions', openDecisions);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const status = element.querySelector('[role=status]') as HTMLElement;
    const spoken = (): string =>
      status.querySelector('.sr-only')?.textContent?.trim() ?? '';
    // What a narrow phone keeps: the parts no container query hides (styles.css, --container-bar-*).
    const narrowest = (): string => {
      const copy = status
        .querySelector('[aria-hidden=true]')
        ?.cloneNode(true) as HTMLElement;
      for (const part of copy.querySelectorAll(
        '[class*="@max-bar-"], [class*="max-phone:hidden"]',
      ))
        part.remove();
      const words: string[] = [];
      const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
      while (walker.nextNode())
        words.push(walker.currentNode.textContent ?? '');
      return words.join(' ').replace(/\s+/g, ' ').trim();
    };
    const button = (name: string): HTMLButtonElement | undefined =>
      [...status.querySelectorAll('button')].find(
        (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name,
      );
    return { status, spoken, narrowest, button };
  };

  it('speaks the whole sentence while the visible one may drop words', () => {
    expect(render(false, 1).spoken()).toBe('1 comment in your feedback');
    expect(render(false, 12).spoken()).toBe('12 comments in your feedback');
    expect(render(false, 3, 2).spoken()).toBe(
      '3 comments in your feedback · 2 open decisions',
    );
    expect(render(false, 1, 1).spoken()).toBe(
      '1 comment in your feedback · 1 open decision',
    );
  });

  it('keeps the count, the open decisions and the whole button on the narrowest phones', () => {
    const plain = render(false, 12);
    expect(plain.narrowest()).toBe('12');
    expect(plain.button('Review and send')).toBeDefined();
    expect(plain.status.className).toContain('max-phone:@container/bar');
    expect(render(false, 3, 2).narrowest()).toBe('3 · 2 open');
  });

  it('drops "comments" before "in your feedback", and sooner with open decisions', () => {
    const word = (openDecisions: number): string =>
      [
        ...render(false, 2, openDecisions).status.querySelectorAll(
          '[aria-hidden=true] span',
        ),
      ].find((part) => part.textContent?.trim() === 'comments')?.className ??
      '';
    expect(word(0)).toContain('@max-bar-words/bar:hidden');
    expect(word(2)).toContain('max-phone:hidden');
  });

  it('in comment mode speaks the drafts and the open decisions whole', () => {
    const banner = render(true, 12, 2);
    expect(banner.spoken()).toBe('12 drafts · 2 open decisions');
    expect(banner.button('Review and send')).toBeDefined();
    expect(banner.button('Done')).toBeDefined();
    expect(render(true, 0).spoken()).toBe('No drafts');
  });
});
