/** A width and a height in CSS pixels. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A point in the stage's coordinates (CSS pixels from its top left). */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** How a figure lies on the stage: its scale and where its top left corner is. */
export interface View {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** The smallest and largest scale a figure may take. */
export interface ScaleLimits {
  readonly min: number;
  readonly max: number;
}

/** One step of the zoom buttons and the `+`/`−` keys. */
export const ZOOM_STEP = 1.25;

/** The space the fitted figure leaves around it. */
export const FIT_PADDING = 24;

/** How much of a figure stays on the stage at least when it is moved away (px, or all of it when smaller). */
export const KEEP_VISIBLE = 64;

/**
 * The view that fits a figure into the stage, centred, with {@link FIT_PADDING} around it, at most `maxScale`
 * (1 for images: natural size up to fit).
 */
export const fitView = (content: Size, stage: Size, maxScale: number): View => {
  const room = {
    width: Math.max(stage.width - 2 * FIT_PADDING, 1),
    height: Math.max(stage.height - 2 * FIT_PADDING, 1),
  };
  const scale = Math.min(
    room.width / Math.max(content.width, 1),
    room.height / Math.max(content.height, 1),
    maxScale,
  );
  return {
    scale,
    x: (stage.width - content.width * scale) / 2,
    y: (stage.height - content.height * scale) / 2,
  };
};

/** The scales a figure may take, from its fitted scale: half of the smaller of fit and 1, up to 8 × the larger. */
export const limitsFor = (fitScale: number): ScaleLimits => ({
  min: Math.min(fitScale, 1) / 2,
  max: Math.max(fitScale, 1) * 8,
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max);

/** Keeps at least {@link KEEP_VISIBLE} px of the figure (or all of a smaller one) on the stage. */
export const clampView = (view: View, content: Size, stage: Size): View => {
  const width = content.width * view.scale;
  const height = content.height * view.scale;
  const keepX = Math.min(KEEP_VISIBLE, width);
  const keepY = Math.min(KEEP_VISIBLE, height);
  return {
    scale: view.scale,
    x: clamp(view.x, keepX - width, stage.width - keepX),
    y: clamp(view.y, keepY - height, stage.height - keepY),
  };
};

/** Scales by `factor` (within `limits`) around `at`, which stays where it is. */
export const zoomAt = (
  view: View,
  factor: number,
  at: Point,
  limits: ScaleLimits,
): View => {
  const scale = clamp(view.scale * factor, limits.min, limits.max);
  const applied = scale / view.scale;
  return {
    scale,
    x: at.x - (at.x - view.x) * applied,
    y: at.y - (at.y - view.y) * applied,
  };
};

/** How far to move a stretch from `start` to `end` so that it lies in a room of `size`, `margin` from its edges. */
const intoRoom = (
  start: number,
  end: number,
  size: number,
  margin: number,
): number =>
  start < margin || end - start > size - 2 * margin
    ? margin - start
    : Math.min(size - margin - end, 0);

/** Moves the figure as little as needed to show `part` (in shares of the figure, 0 to 1); a larger one from its start. */
export const showPart = (
  view: View,
  content: Size,
  stage: Size,
  part: Point & Size,
): View => {
  const width = content.width * view.scale;
  const height = content.height * view.scale;
  const x = view.x + part.x * width;
  const y = view.y + part.y * height;
  return panBy(
    view,
    intoRoom(x, x + part.width * width, stage.width, FIT_PADDING),
    intoRoom(y, y + part.height * height, stage.height, FIT_PADDING),
  );
};

/** Moves the figure by `dx`, `dy`. */
export const panBy = (view: View, dx: number, dy: number): View => ({
  scale: view.scale,
  x: view.x + dx,
  y: view.y + dy,
});

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const middle = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

/**
 * Two fingers moved from `before` to `after`: the figure scales by how far they spread (around their middle) and
 * follows their middle.
 */
export const pinch = (
  view: View,
  before: readonly [Point, Point],
  after: readonly [Point, Point],
  limits: ScaleLimits,
): View => {
  const from = middle(...before);
  const to = middle(...after);
  const factor = distance(...after) / Math.max(distance(...before), 1);
  return panBy(
    zoomAt(view, factor, from, limits),
    to.x - from.x,
    to.y - from.y,
  );
};

/** The zoom factor of a wheel event: a mouse wheel's lines or pixels, a trackpad pinch (Ctrl) faster. */
export const wheelFactor = (
  deltaY: number,
  deltaMode: number,
  pinching: boolean,
): number => {
  const pixels =
    deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-pixels * (pinching ? 0.01 : 0.0015));
};
