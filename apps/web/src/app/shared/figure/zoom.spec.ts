import {
  clampView,
  FIT_PADDING,
  fitView,
  KEEP_VISIBLE,
  limitsFor,
  panBy,
  pinch,
  showPart,
  wheelFactor,
  zoomAt,
} from './zoom';

describe('the figure zoom', () => {
  const stage = { width: 1000, height: 600 };

  it('fits a large figure into the stage, centred', () => {
    const view = fitView({ width: 2000, height: 500 }, stage, 1);
    expect(view.scale).toBeCloseTo((1000 - 2 * FIT_PADDING) / 2000);
    expect(view.x).toBeCloseTo(FIT_PADDING);
    expect(view.y).toBeCloseTo((600 - 500 * view.scale) / 2);
  });

  it('shows a small image at its natural size and lets a diagram grow up to its limit', () => {
    expect(fitView({ width: 200, height: 100 }, stage, 1).scale).toBe(1);
    expect(fitView({ width: 200, height: 100 }, stage, 2).scale).toBe(2);
    expect(fitView({ width: 200, height: 100 }, stage, 1)).toMatchObject({
      x: 400,
      y: 250,
    });
  });

  it('limits the scale around the fitted one', () => {
    expect(limitsFor(0.4)).toEqual({ min: 0.2, max: 8 });
    expect(limitsFor(2)).toEqual({ min: 0.5, max: 16 });
  });

  it('zooms around a point that stays in place', () => {
    const view = { scale: 1, x: 100, y: 50 };
    const at = { x: 300, y: 250 };
    const zoomed = zoomAt(view, 2, at, { min: 0.5, max: 4 });
    expect(zoomed.scale).toBe(2);
    // The figure's point under `at` before: (200, 200); after: 200 × 2 + offset = at.
    expect(zoomed.x + 200 * 2).toBe(at.x);
    expect(zoomed.y + 200 * 2).toBe(at.y);
  });

  it('stops at the limits', () => {
    const view = { scale: 3, x: 0, y: 0 };
    expect(zoomAt(view, 2, { x: 0, y: 0 }, { min: 0.5, max: 4 }).scale).toBe(4);
    expect(
      zoomAt({ ...view, scale: 0.6 }, 0.5, { x: 0, y: 0 }, { min: 0.5, max: 4 })
        .scale,
    ).toBe(0.5);
  });

  it('pans and keeps part of the figure on the stage', () => {
    const content = { width: 400, height: 300 };
    expect(panBy({ scale: 1, x: 10, y: 10 }, 5, -5)).toEqual({
      scale: 1,
      x: 15,
      y: 5,
    });
    expect(clampView({ scale: 1, x: 5000, y: -5000 }, content, stage)).toEqual({
      scale: 1,
      x: stage.width - KEEP_VISIBLE,
      y: KEEP_VISIBLE - 300,
    });
    const tiny = clampView(
      { scale: 1, x: -100, y: 0 },
      { width: 20, height: 20 },
      stage,
    );
    expect(tiny.x).toBe(0);
  });

  it('pinches: spreads scale around the fingers and follows their middle', () => {
    const view = { scale: 1, x: 0, y: 0 };
    const limits = { min: 0.1, max: 10 };
    const spread = pinch(
      view,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 50, y: 100 },
        { x: 250, y: 100 },
      ],
      limits,
    );
    expect(spread.scale).toBe(2);
    expect(spread.x).toBe(-150);
    const moved = pinch(
      view,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 110, y: 120 },
        { x: 210, y: 120 },
      ],
      limits,
    );
    expect(moved).toEqual({ scale: 1, x: 10, y: 20 });
  });

  it('reads wheels: down zooms out, up zooms in, a pinch faster, lines as pixels', () => {
    expect(wheelFactor(100, 0, false)).toBeLessThan(1);
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelFactor(-10, 0, true)).toBeCloseTo(
      wheelFactor(-100 / 1.5, 0, false),
    );
    expect(wheelFactor(3, 1, false)).toBeCloseTo(wheelFactor(48, 0, false));
  });

  it('moves as little as needed to show a part, a larger one from its start', () => {
    const content = { width: 2000, height: 1000 };
    const part = { x: 0.9, y: 0.1, width: 0.05, height: 0.1 };
    const at = { scale: 1, x: 0, y: 0 };
    // From 1800 to 1900 px: out on the right; its height is in view already.
    const right = showPart(at, content, stage, part);
    expect(right.x).toBeCloseTo(1000 - FIT_PADDING - 1900);
    expect(right.y).toBe(0);
    expect(showPart(right, content, stage, part)).toEqual(right);
    expect(
      showPart(right, content, stage, { ...part, x: 0, width: 0.8 }).x,
    ).toBe(FIT_PADDING);
  });
});
