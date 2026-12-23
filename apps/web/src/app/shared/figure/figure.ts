import type { Injector } from '@angular/core';
import type { SafeHtml } from '@angular/platform-browser';

import { TARGET_ATTR, TARGET_SELECTOR } from '../comments/dom';

/**
 * A figure to view large: a diagram's finished, sanitized SVG (the same markup the page shows, never rendered
 * again) or an image of the bundle.
 */
export type Figure = {
  /** The place it is about, for a comment on the whole of it. */
  readonly target?: string;
} & (
  | {
      readonly kind: 'diagram';
      /** What the viewer is named by ("Diagram of step 2"). */
      readonly label: string;
      /** The SVG from `renderDiagram`, already trusted by `trustSvg`. */
      readonly svg: SafeHtml;
      /** Whether its linked nodes can be followed from the viewer (the page around it opens references). */
      readonly followable: boolean;
    }
  | {
      readonly kind: 'image';
      readonly label: string;
      /** The image's URL as the page loaded it (the version's asset route). */
      readonly src: string;
    }
);

/** A linked node activated in the viewer: the page follows it as if it had been activated there. */
export interface FigureFollow {
  readonly ref: string;
  readonly event: MouseEvent | KeyboardEvent;
}

/** On the "View large" button of an image in rendered Markdown (`renderMarkdown` makes it). */
export const VIEW_LARGE_ATTR = 'data-cb-view-large';

/**
 * The "View large" button's look (DESIGN.md "Figures"): a 30 px paper square in the figure's top right corner,
 * shown on hover and focus where there is a pointer, always on touch screens. Its figure carries `group/figure`.
 */
export const VIEW_LARGE_CLASSES =
  'absolute top-2 right-2 z-3 grid size-7.5 cursor-pointer place-items-center rounded-control border border-edge bg-paper/92 p-0 text-graphite ' +
  'opacity-0 transition-[opacity,background-color,border-color,color] duration-(--app-press) ease-app ' +
  'group-hover/figure:opacity-100 focus-visible:opacity-100 hover:border-crease hover:bg-wash hover:text-ink ' +
  '[@media(hover:none)]:opacity-100';

/**
 * Opens a figure full screen over everything (its viewer is loaded on first use, out of the first page's bundle)
 * and answers the linked node activated there, if any. Focus goes back to `origin` when it closes.
 */
export const openFigure = async (
  injector: Injector,
  figure: Figure,
  origin: HTMLElement,
): Promise<FigureFollow | undefined> => {
  const { openFigureViewer } = await import('./figure-viewer.component');
  const target = origin.closest(TARGET_SELECTOR)?.getAttribute(TARGET_ATTR);
  return openFigureViewer(
    injector,
    target == null ? figure : { ...figure, target },
    origin,
  );
};

/**
 * Opens images of rendered Markdown large: one listener on the document for every "View large" button
 * `renderMarkdown` puts on an image (walkthrough blocks, OpenSpec documents, the pane). Returns the remover.
 */
export const listenForImageButtons = (
  document: Document,
  injector: Injector,
): (() => void) => {
  const listener = (event: MouseEvent): void => {
    const button =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(`button[${VIEW_LARGE_ATTR}]`)
        : null;
    const image = button?.parentElement?.querySelector('img');
    if (button == null || image == null) return;
    event.preventDefault();
    void openFigure(
      injector,
      {
        kind: 'image',
        label: image.alt || 'Image',
        src: image.currentSrc || image.src,
      },
      button,
    );
  };
  document.addEventListener('click', listener);
  return () => document.removeEventListener('click', listener);
};
