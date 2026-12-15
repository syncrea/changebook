import { TestBed } from '@angular/core/testing';

import {
  handlersOf,
  isTyping,
  ShortcutRegistry,
  type Shortcut,
} from './shortcuts';

const press = (
  key: string,
  target?: Element,
  init: KeyboardEventInit = {},
): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  (target ?? document.body).dispatchEvent(event);
  return event;
};

describe('keyboard shortcuts', () => {
  it('knows text fields, where keys are ignored', () => {
    const input = document.createElement('input');
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    const inside = document.createElement('span');
    div.append(inside);
    expect([
      isTyping(input),
      isTyping(inside),
      isTyping(document.body),
    ]).toEqual([true, true, false]);
  });

  it('tries the higher priority first', () => {
    const shortcuts: Shortcut[] = [
      {
        key: 'Escape',
        label: 'mode',
        group: 'x',
        priority: 10,
        run: () => true,
      },
      {
        key: 'Escape',
        label: 'pane',
        group: 'x',
        priority: 20,
        run: () => true,
      },
    ];
    expect(handlersOf(shortcuts, 'Escape').map((s) => s.label)).toEqual([
      'pane',
      'mode',
    ]);
  });

  it('passes Esc on when the pane is closed, ignores fields and modifiers, and stops after registration ends', () => {
    TestBed.configureTestingModule({});
    const registry = TestBed.inject(ShortcutRegistry);
    const ran: string[] = [];
    const destroy = {
      callbacks: [] as (() => void)[],
      onDestroy(fn: () => void) {
        this.callbacks.push(fn);
        return () => undefined;
      },
    };
    registry.register(
      [
        {
          key: 'Escape',
          label: 'pane',
          group: 'x',
          priority: 20,
          run: () => false,
        },
        {
          key: 'Escape',
          label: 'mode',
          group: 'x',
          priority: 10,
          run: () => void ran.push('mode'),
        },
        {
          key: 'c',
          label: 'comment',
          group: 'x',
          run: () => void ran.push('c'),
        },
      ],
      destroy as never,
    );
    expect(press('Escape').defaultPrevented).toBe(true);
    const field = document.body.appendChild(document.createElement('textarea'));
    press('c', field);
    press('c', undefined, { ctrlKey: true });
    press('c');
    destroy.callbacks.forEach((fn) => fn());
    press('c');
    field.remove();
    expect(ran).toEqual(['mode', 'c']);
  });
});
