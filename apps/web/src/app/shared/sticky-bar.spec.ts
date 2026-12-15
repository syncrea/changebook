import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { barHeight, observeScrolledOut, scrolledOut } from './sticky-bar';

const crossing = (
  isIntersecting: boolean,
  bottom: number,
  rootTop: number | null = 0,
) => ({
  isIntersecting,
  boundingClientRect: { bottom },
  rootBounds: rootTop === null ? null : { top: rootTop },
});

describe('the sticky bar', () => {
  it('counts an element as scrolled out once it left over the top edge', () => {
    expect(scrolledOut(crossing(false, -10))).toBe(true);
    expect(scrolledOut(crossing(false, 0))).toBe(true);
    expect(scrolledOut(crossing(false, 40, 48))).toBe(true);
  });

  it('does not count it while in view or still below the fold', () => {
    expect(scrolledOut(crossing(true, 120))).toBe(false);
    expect(scrolledOut(crossing(true, -1))).toBe(false);
    expect(scrolledOut(crossing(false, 1200))).toBe(false);
    expect(scrolledOut(crossing(false, 1200, null))).toBe(false);
  });

  it('reads the bar height from --bar-h, 0 without one', () => {
    const element = document.createElement('div');
    document.body.append(element);
    expect(barHeight(element)).toBe(0);
    element.style.setProperty('--bar-h', '48px');
    expect(barHeight(element)).toBe(48);
    element.style.setProperty('--bar-h', 'nonsense');
    expect(barHeight(element)).toBe(0);
    element.remove();
  });

  it('follows the element it watches with an IntersectionObserver', () => {
    const observed: Element[] = [];
    let report: (entries: readonly unknown[]) => void = () => undefined;
    let disconnected = 0;
    class FakeObserver {
      constructor(callback: (entries: readonly unknown[]) => void) {
        report = callback;
      }
      observe(element: Element): void {
        observed.push(element);
      }
      disconnect(): void {
        disconnected++;
      }
    }
    const original = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver =
      FakeObserver as unknown as typeof IntersectionObserver;
    try {
      @Component({
        template: `@if (shown()) {
          <p #head>Title</p>
        }`,
      })
      class HostComponent {
        readonly shown = signal(true);
        readonly head = viewChild<ElementRef<HTMLElement>>('head');
        readonly out = observeScrolledOut(() => this.head()?.nativeElement);
      }
      const fixture = TestBed.createComponent(HostComponent);
      fixture.detectChanges();
      TestBed.tick();
      expect(observed).toHaveLength(1);
      expect(fixture.componentInstance.out()).toBe(false);

      report([crossing(false, -5)]);
      expect(fixture.componentInstance.out()).toBe(true);
      report([crossing(true, 30)]);
      expect(fixture.componentInstance.out()).toBe(false);

      fixture.componentInstance.shown.set(false);
      fixture.detectChanges();
      TestBed.tick();
      expect(disconnected).toBe(1);
      expect(fixture.componentInstance.out()).toBe(false);

      fixture.destroy();
    } finally {
      globalThis.IntersectionObserver = original;
    }
  });
});
