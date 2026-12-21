/** What {@link keyboardHeight} reads of a `VisualViewport`. */
export interface VisibleArea {
  readonly height: number;
  readonly offsetTop: number;
  readonly scale: number;
}

/** What is hidden below this is a browser's toolbar on its way in or out, never a keyboard. */
const LEAST = 100;

/**
 * How much of the bottom of the page an on-screen keyboard covers, in CSS pixels. Phones lay the page out as if the
 * keyboard were not there and shrink only the visual viewport, so whatever is fixed to the bottom ends up behind it.
 * On a page the reader zoomed into, the part scrolled out of view is not the keyboard's.
 */
export const keyboardHeight = (
  pageHeight: number,
  visible: VisibleArea,
): number => {
  const zoomed = visible.scale > 1.01;
  const covered = Math.round(
    pageHeight -
      visible.height * visible.scale -
      (zoomed ? 0 : visible.offsetTop),
  );
  return covered < LEAST ? 0 : covered;
};

/**
 * Keeps the custom property `--keyboard` on the root element at {@link keyboardHeight}, for everything that sits at
 * the bottom of the window (overlays and dialogs in styles.css, the pane's bottom sheet). Returns how to stop.
 */
export const followKeyboard = (document: Document): (() => void) => {
  const view = document.defaultView;
  const visible = view?.visualViewport;
  if (view === null || visible === null || visible === undefined)
    return () => undefined;
  const root = document.documentElement;
  const measure = (): void => {
    root.style.setProperty(
      '--keyboard',
      `${keyboardHeight(view.innerHeight, visible)}px`,
    );
  };
  measure();
  visible.addEventListener('resize', measure);
  visible.addEventListener('scroll', measure);
  return () => {
    visible.removeEventListener('resize', measure);
    visible.removeEventListener('scroll', measure);
    root.style.removeProperty('--keyboard');
  };
};
