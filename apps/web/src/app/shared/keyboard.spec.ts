import { followKeyboard, keyboardHeight } from './keyboard';

describe('keyboardHeight', () => {
  it('is what the keyboard covers, less what the page was pushed up by', () => {
    expect(keyboardHeight(800, { height: 460, offsetTop: 0, scale: 1 })).toBe(
      340,
    );
    expect(keyboardHeight(800, { height: 460, offsetTop: 120, scale: 1 })).toBe(
      220,
    );
  });

  it('is 0 without a keyboard: a toolbar, a zoomed page', () => {
    expect(keyboardHeight(800, { height: 744, offsetTop: 0, scale: 1 })).toBe(
      0,
    );
    expect(keyboardHeight(800, { height: 400, offsetTop: 100, scale: 2 })).toBe(
      0,
    );
  });
});

describe('followKeyboard', () => {
  it('keeps --keyboard on the root until stopped', () => {
    const visible = Object.assign(new EventTarget(), {
      height: 800,
      offsetTop: 0,
      scale: 1,
    });
    const root = document.createElement('html');
    const stop = followKeyboard({
      defaultView: { innerHeight: 800, visualViewport: visible },
      documentElement: root,
    } as unknown as Document);
    expect(root.style.getPropertyValue('--keyboard')).toBe('0px');
    visible.height = 480;
    visible.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--keyboard')).toBe('320px');
    stop();
    expect(root.style.getPropertyValue('--keyboard')).toBe('');
  });
});
