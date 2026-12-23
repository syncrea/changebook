import { Injectable, signal, type Signal } from '@angular/core';

/** On the figure viewer: its figure is part of the page for comment mode, though it lies in an overlay. */
export const FIGURE_ATTR = 'data-cb-figure';

/** Comment mode as the figure viewer needs it; the comment layer gives it while it is on the page. */
export interface FigureCommentHost {
  readonly on: Signal<boolean>;
  readonly drafts: Signal<number>;
  readonly openDecisions: Signal<number>;
  /** The label of the place under the pointer or focus: the page's own lies behind the viewer. */
  readonly label: Signal<{
    readonly text: string;
    readonly x: number;
    readonly y: number;
  } | null>;
  /** Comment mode on or off. */
  readonly toggle: () => void;
  /** Opens "Review and send". */
  readonly review: () => void;
  /** Closes the innermost thing of comment mode: the composer, a thread, the mode; `false` when nothing was open. */
  readonly escape: () => boolean;
  /** Closes the composer and a thread before the viewer goes; `false` when typed text is in the way (it asks). */
  readonly settle: () => boolean;
  /** The figure moved on the screen: what floats beside it follows. */
  readonly moved: () => void;
  /** The figure is drawn or has another size: its pins are placed again. */
  readonly refresh: () => void;
}

/**
 * Where the comment layer and the figure viewer meet: the viewer opens from anywhere (a diagram, an image in
 * Markdown), and offers comments only where a layer is on the page.
 */
@Injectable({ providedIn: 'root' })
export class FigureComments {
  readonly host = signal<FigureCommentHost | null>(null);
  /** Moves the open viewer's figure up by some pixels (a phone's keyboard covers the place commented on). */
  lift: ((by: number) => void) | null = null;
}
