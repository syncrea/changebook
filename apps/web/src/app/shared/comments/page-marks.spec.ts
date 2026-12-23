import { ApplicationRef, EnvironmentInjector, Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Thread } from '@changebook/format/contract';

import { PageMarks, type MarksState } from './page-marks';
import type { PinGroup } from './pins';

const group = (ref: string, number: number): [string, PinGroup] => [
  ref,
  { ref, number, tone: 'open', threads: [{} as Thread] },
];

const state = (refs: readonly string[], commenting = false): MarksState => ({
  groups: new Map(refs.map((ref, i) => group(ref, i + 1))),
  folded: new Set(),
  popover: null,
  commenting,
  placed: [],
  bundleId: 'b',
});

describe('the pins of rows and of the parts of diagrams', () => {
  const setUp = (html: string) => {
    document.body.innerHTML = html;
    const clicked = vi.fn();
    const marks = new PageMarks({
      document,
      environment: TestBed.inject(EnvironmentInjector),
      injector: TestBed.inject(Injector),
      appRef: TestBed.inject(ApplicationRef),
      pinClicked: clicked,
      act: () => undefined,
    });
    return { marks, clicked };
  };
  const pins = (): HTMLElement[] => [
    ...document.querySelectorAll<HTMLElement>('[data-cb-ui="pin"]'),
  ];
  const at = (element: Element | null, box: Partial<DOMRect>): void => {
    if (element === null) throw new Error('not on the page');
    element.getBoundingClientRect = () => box as DOMRect;
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it("puts a row's pin into its last cell, at the height of the row on phones too", () => {
    const { marks } = setUp(`<div data-cb-target="walk:a/1"><table><tbody>
      <tr data-cb-target="walk:a/1~r1"><td>one</td><td>two</td></tr>
      <tr data-cb-target="walk:a/1~r2"><td>three</td><td>four</td></tr>
    </tbody></table></div>`);
    marks.sync(state(['walk:a/1~r2']));
    const [pin] = pins();
    const cell = document.querySelectorAll('td')[3];
    expect(pin?.parentElement).toBe(cell);
    expect(cell?.hasAttribute('data-cb-anchored')).toBe(true);
    expect(pin?.className).toContain('max-phone:top-');
    expect(pin?.className).not.toContain('max-phone:-top-');
  });

  it('gives a participant one pin and one Tab stop, at its upper box', () => {
    const { marks, clicked } = setUp(`<div class="cb-diagram"><svg>
      <g id="top" data-cb-target="walk:a/1/api"></g>
      <g id="low" data-cb-target="walk:a/1/api" data-cb-twin=""></g>
    </svg></div>`);
    marks.sync(state(['walk:a/1/api'], true));
    expect(pins()).toHaveLength(1);
    expect(document.querySelectorAll('[tabindex]')).toHaveLength(1);
    pins()[0]?.click();
    expect(clicked).toHaveBeenCalledWith(document.querySelector('#top'));
    expect(marks.pins().map(([target]) => target.id)).toEqual(['top']);
  });

  it('counts the sideways scroll of a diagram, and pins a message at its area', () => {
    const { marks } = setUp(`<div class="cb-diagram"><svg>
      <g data-cb-target="walk:a/1~m1" class="cb-part"><rect class="cb-area"/><text>x</text></g>
    </svg></div>`);
    const host = document.querySelector('.cb-diagram') as HTMLElement;
    at(host, { left: 10, top: 20 });
    at(document.querySelector('g'), { right: 500, top: 90 });
    at(document.querySelector('.cb-area'), { right: 210, top: 100 });
    marks.sync(state(['walk:a/1~m1']));
    expect(pins()[0]?.style.left).toBe('200px');
    host.scrollLeft = 150;
    at(document.querySelector('.cb-area'), { right: 60, top: 100 });
    marks.sync(state(['walk:a/1~m1']));
    expect(pins()[0]?.style.left).toBe('200px');
    expect(pins()[0]?.style.top).toBe('80px');
  });

  it('places pins in a figure viewed large in shares of its size, and none in other overlays', () => {
    const { marks } = setUp(`<div class="cdk-overlay-container">
      <div data-cb-figure><div id="host"><svg><g data-cb-target="walk:a/1/x"></g></svg></div></div>
      <p data-cb-target="walk:a/1/x">a preview</p>
    </div>`);
    at(document.querySelector('#host'), {
      left: 100,
      top: 50,
      width: 400,
      height: 200,
    });
    at(document.querySelector('g'), { right: 200, top: 100 });
    marks.sync(state(['walk:a/1/x']));
    const [pin, ...more] = pins();
    expect(more).toEqual([]);
    expect(pin?.style.left).toBe('25%');
    expect(pin?.style.top).toBe('25%');
  });
});
