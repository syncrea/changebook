import { Dialog, DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
  type Injector,
} from '@angular/core';

import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import { FeedbackBarComponent } from '../comments/feedback-bar.component';
import { TargetLabelComponent } from '../comments/target-label.component';
import { KeyDirective } from '../key.directive';
import { fitAreas, unmarkDiagram } from '../walk/diagram-parts';
import type { Figure, FigureFollow } from './figure';
import { FIGURE_ATTR, FigureComments } from './figure-comments';
import {
  clampView,
  fitView,
  limitsFor,
  panBy,
  pinch,
  showPart,
  wheelFactor,
  ZOOM_STEP,
  zoomAt,
  type Point,
  type Size,
  type View,
} from './zoom';

/** How far a pointer moves before a press becomes a drag (and no longer a click on a node). */
const DRAG_THRESHOLD = 4;
/** The same for a finger, which never rests quite still in a tap. */
const TOUCH_THRESHOLD = 10;
/** How far an arrow key moves the figure (Shift: three times as far). */
const ARROW_STEP = 64;
/** The size of an image the browser does not know the size of (an SVG without one). */
const FALLBACK_SIZE: Size = { width: 800, height: 600 };

/** How a button or key zoom glides (none under reduced motion). */
const GLIDE =
  'motion-safe:transition-[transform,width,height] motion-safe:duration-200 motion-safe:ease-app';

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** The size a diagram's SVG draws at: its `viewBox` (Mermaid always writes one), else its box. */
export const svgSize = (svg: Element): Size => {
  const [, , width = 0, height = 0] = (svg.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (width > 0 && height > 0) return { width, height };
  const rect = svg.getBoundingClientRect();
  return rect.width > 0 ? rect : FALLBACK_SIZE;
};

/**
 * A figure full screen (DESIGN.md "Figures"): on paper, fitted to the screen, with zoom out, the zoom level
 * (it fits again), zoom in and close. The wheel and a trackpad pinch zoom at the pointer, a drag moves the
 * figure, two fingers pinch and move it; the keys `+` `−` `0` and the arrows do the same. A diagram's linked
 * nodes stay links: activating one closes the viewer and answers it, for the page to follow. Where the page has
 * comments (`FigureComments`), so has the viewer: the figure and a diagram's parts are the page's places again, with
 * their pins; the Comment button and `c` switch comment mode, a click or tap then comments, a drag still moves. Esc
 * leaves the composer, the thread, comment mode, then the viewer.
 */
@Component({
  selector: 'app-figure-viewer',
  imports: [
    ButtonDirective,
    FeedbackBarComponent,
    IconComponent,
    KeyDirective,
    TargetLabelComponent,
  ],
  host: {
    class: 'flex h-dvh w-screen flex-col bg-paper text-ink [--bar-h:52px]',
    [FIGURE_ATTR]: '',
    '[attr.data-commenting]': 'commenting() ? "" : null',
    '(keydown)': 'key($event)',
  },
  template: `
    <header
      class="flex h-13 shrink-0 items-center gap-1 border-b border-seam pr-2 pl-5 max-phone:pl-4"
    >
      <h2
        class="m-0 mr-auto min-w-0 truncate text-title text-ink"
        [id]="titleId"
      >
        {{ figure.label }}
      </h2>
      @if (comments(); as c) {
        <button
          type="button"
          appButton
          class="mr-2 max-phone:h-8.5 max-phone:min-w-8.5 max-phone:px-2"
          title="Comment (c)"
          aria-label="Comment"
          aria-keyshortcuts="c"
          [attr.aria-pressed]="commenting()"
          (click)="c.toggle()"
        >
          <app-icon name="comment" />
          <span class="max-phone:hidden">Comment</span>
          <kbd
            appKey
            [tone]="commenting() ? 'on-fill' : 'light'"
            class="max-phone:hidden"
            >c</kbd
          >
        </button>
      }
      <button
        type="button"
        appButton
        variant="ghost"
        size="icon"
        aria-label="Zoom out"
        aria-keyshortcuts="-"
        [disabled]="atMin()"
        (click)="zoomBy(1 / step)"
      >
        <app-icon name="zoom-out" />
      </button>
      <button
        type="button"
        appButton
        variant="ghost"
        size="sm"
        class="min-w-15 font-mono tabular-nums"
        title="Fit to the screen (0)"
        aria-keyshortcuts="0"
        [attr.aria-label]="'Zoom ' + percent() + '%, fit to the screen'"
        (click)="fit(true)"
      >
        {{ percent() }}%
      </button>
      <button
        type="button"
        appButton
        variant="ghost"
        size="icon"
        aria-label="Zoom in"
        aria-keyshortcuts="+"
        [disabled]="atMax()"
        (click)="zoomBy(step)"
      >
        <app-icon name="zoom-in" />
      </button>
      <span class="mx-1.5 h-5 w-px bg-seam" aria-hidden="true"></span>
      <button
        type="button"
        appButton
        variant="ghost"
        size="icon"
        aria-label="Close"
        aria-keyshortcuts="Escape"
        (click)="close()"
      >
        <app-icon name="close" />
      </button>
    </header>
    <div
      #stage
      class="sheet min-h-0 flex-1 touch-none overflow-hidden rounded-none shadow-none outline-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      [class.cursor-grab]="!dragging()"
      [class.cursor-grabbing]="dragging()"
      tabindex="0"
      role="group"
      [attr.aria-label]="stageLabel()"
      data-autofocus
      (scroll)="scrolled()"
      (focusin)="focused($event)"
      (wheel)="wheel($event)"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerup)="up($event)"
      (pointercancel)="up($event)"
      (click)="click($event)"
      (keydown.enter)="enter($event)"
    >
      <div
        #content
        class="absolute top-0 left-0"
        [class]="animate() ? glide : ''"
        [style.transform]="transform()"
        [style.width.px]="size().width * view().scale"
        [style.height.px]="size().height * view().scale"
        [attr.data-cb-target]="comments() ? figure.target : null"
        (transitionend)="comments()?.moved()"
      >
        @switch (figure.kind) {
          @case ('diagram') {
            <div
              #diagram
              class="cb-diagram cb-viewer size-full"
              [innerHTML]="diagramSvg"
            ></div>
          }
          @case ('image') {
            <img
              #image
              class="block size-full max-w-none"
              draggable="false"
              [src]="imageSrc"
              [alt]="figure.label"
              (load)="imageLoaded()"
            />
          }
        }
      </div>
      @if (!commenting()) {
        <p
          class="pointer-events-none absolute bottom-3 left-1/2 m-0 -translate-x-1/2 rounded-full border border-hairline bg-paper/92 px-3 py-1 text-label whitespace-nowrap text-mist"
          aria-hidden="true"
        >
          <span class="[@media(hover:none)]:hidden"
            >Drag to move · scroll to zoom ·
            <span class="font-mono">+ − 0</span></span
          ><span class="hidden [@media(hover:none)]:inline"
            >Drag to move · pinch to zoom</span
          >
        </p>
      }
    </div>
    @if (comments(); as c) {
      @if (c.label(); as l) {
        <app-target-label [label]="l" />
      }
      @if (commenting()) {
        <app-feedback-bar
          [commenting]="true"
          [drafts]="c.drafts()"
          [openDecisions]="c.openDecisions()"
          hint="click a part · drag to move"
          (review)="c.review()"
          (done)="c.toggle()"
        />
      }
    }
  `,
})
export class FigureViewerComponent {
  readonly figure = inject<Figure>(DIALOG_DATA);
  readonly #ref =
    inject<DialogRef<FigureFollow, FigureViewerComponent>>(DialogRef);

  readonly #document = inject(DOCUMENT);
  readonly #figures = inject(FigureComments);
  /** Comment mode of the page, or null where there is none or the figure is no place to comment on. */
  readonly comments = computed(() =>
    this.figure.target === undefined ? null : this.#figures.host(),
  );
  readonly commenting = computed(() => this.comments()?.on() === true);

  readonly step = ZOOM_STEP;
  readonly glide = GLIDE;
  readonly titleId = `cb-figure-title-${Math.random().toString(36).slice(2, 8)}`;
  readonly diagramSvg = this.figure.kind === 'diagram' ? this.figure.svg : null;
  readonly imageSrc = this.figure.kind === 'image' ? this.figure.src : null;

  readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  readonly content = viewChild.required<ElementRef<HTMLElement>>('content');
  readonly diagram = viewChild<ElementRef<HTMLElement>>('diagram');
  readonly image = viewChild<ElementRef<HTMLImageElement>>('image');

  /** The figure's own size (its SVG's viewBox, the image's natural size). */
  readonly size = signal<Size>(FALLBACK_SIZE);
  readonly view = signal<View>({ scale: 1, x: 0, y: 0 });
  /** The fitted scale, which the limits and the level's 100 % relate to. */
  readonly fitScale = signal(1);
  /** Whether the view follows the stage's size (until the owner zooms or moves). */
  readonly #fitted = signal(true);
  readonly dragging = signal(false);
  /** Button and key zooms glide; the wheel, drags and pinches follow the hand directly. */
  readonly animate = signal(false);

  readonly limits = computed(() => limitsFor(this.fitScale()));
  readonly percent = computed(() => Math.round(this.view().scale * 100));
  readonly atMin = computed(
    () => this.view().scale <= this.limits().min + 1e-6,
  );
  readonly atMax = computed(
    () => this.view().scale >= this.limits().max - 1e-6,
  );
  readonly transform = computed(
    () => `translate(${this.view().x}px, ${this.view().y}px)`,
  );
  readonly stageLabel = computed(
    () =>
      `${this.figure.label} at ${this.percent()}%. Drag or use the arrow keys to move, plus and minus to zoom, 0 to fit.`,
  );

  /** The pointers down on the stage, where they are now. */
  readonly #pointers = new Map<number, Point>();
  #pressedAt: Point | null = null;
  #moved = false;

  constructor() {
    this.#ref.disableClose = true; // Esc is ours (the page's shortcuts must not see it); a scrim click still closes.
    this.#ref.backdropClick.subscribe(() => this.close());
    const destroyRef = inject(DestroyRef);
    this.#listen(destroyRef);
    // Pins are placed on the drawn figure; the label and the composer follow it as it moves.
    afterRenderEffect(() => {
      this.size();
      untracked(() => this.comments()?.refresh());
    });
    afterRenderEffect(() => {
      this.view();
      untracked(() => this.comments()?.moved());
    });
    afterNextRender(() => {
      this.#prepareDiagram();
      this.fit(false);
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(() => {
        if (this.#fitted()) this.fit(false);
        else this.#set(this.view(), false);
      });
      observer.observe(this.stage().nativeElement);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /** What must come before the page's own listeners, and moving the figure for the page. */
  #listen(destroyRef: DestroyRef): void {
    const view = this.#document.defaultView;
    if (view === null) return;
    // The click that ends a drag comments on nothing and follows nothing.
    const click = (event: MouseEvent): void => {
      if (!this.#moved) return;
      this.#moved = false;
      if (!this.#inStage(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    // Focus can get lost (a thread closed under it): the keys stay the viewer's, not the page's behind it.
    const key = (event: KeyboardEvent): void => {
      if (event.target === view.document.body) this.key(event);
    };
    view.addEventListener('click', click, true);
    view.addEventListener('keydown', key, true);
    const lift = (by: number): void => this.#pan(0, -by, true);
    this.#figures.lift = lift;
    destroyRef.onDestroy(() => {
      view.removeEventListener('click', click, true);
      view.removeEventListener('keydown', key, true);
      if (this.#figures.lift === lift) this.#figures.lift = null;
    });
  }

  #inStage(target: EventTarget | null): boolean {
    return (
      target instanceof Node && this.stage().nativeElement.contains(target)
    );
  }

  /** The stage's size now. */
  #stageSize(): Size {
    const rect = this.stage().nativeElement.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }

  #center(): Point {
    const stage = this.#stageSize();
    return { x: stage.width / 2, y: stage.height / 2 };
  }

  /** Reads the diagram's size; without comments on the page the copy is no comment target either. */
  #prepareDiagram(): void {
    const host = this.diagram()?.nativeElement;
    const svg = host?.querySelector('svg');
    if (host === undefined || svg == null) return;
    this.size.set(svgSize(svg));
    const followable = this.figure.kind === 'diagram' && this.figure.followable;
    if (this.comments() === null) unmarkDiagram(host);
    else fitAreas(host);
    if (followable) return;
    for (const node of Array.from(host.querySelectorAll('[data-ref]'))) {
      for (const name of ['data-ref', 'role', 'tabindex', 'aria-label'])
        node.removeAttribute(name);
      node.classList.remove('cb-link');
    }
  }

  imageLoaded(): void {
    const image = this.image()?.nativeElement;
    if (image === undefined) return;
    this.size.set(
      image.naturalWidth > 0
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : FALLBACK_SIZE,
    );
    this.fit(false);
  }

  #set(view: View, animate: boolean): void {
    this.animate.set(animate);
    this.view.set(clampView(view, this.size(), this.#stageSize()));
  }

  /** Fits the figure to the stage (a diagram up to twice its size, an image up to its natural size). */
  fit(animate: boolean): void {
    const view = fitView(
      this.size(),
      this.#stageSize(),
      this.figure.kind === 'diagram' ? 2 : 1,
    );
    this.fitScale.set(view.scale);
    this.#fitted.set(true);
    this.animate.set(animate);
    this.view.set(view);
  }

  zoomBy(factor: number, at: Point = this.#center(), animate = true): void {
    this.#fitted.set(false);
    this.#set(zoomAt(this.view(), factor, at, this.limits()), animate);
  }

  #pan(dx: number, dy: number, animate: boolean): void {
    this.#fitted.set(false);
    this.#set(panBy(this.view(), dx, dy), animate);
  }

  #local(event: { clientX: number; clientY: number }): Point {
    const rect = this.stage().nativeElement.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** A place that takes the focus by keyboard comes into view, wherever the figure was moved. */
  focused(event: FocusEvent): void {
    const place = event.target;
    const content = this.content().nativeElement;
    if (!(place instanceof Element) || !content.contains(place)) return;
    if (place === content || !place.matches(':focus-visible')) return;
    // In shares of the figure: a zoom may still be gliding.
    const box = place.getBoundingClientRect();
    const frame = content.getBoundingClientRect();
    const view = showPart(this.view(), this.size(), this.#stageSize(), {
      x: (box.left - frame.left) / frame.width,
      y: (box.top - frame.top) / frame.height,
      width: box.width / frame.width,
      height: box.height / frame.height,
    });
    if (view.x === this.view().x && view.y === this.view().y) return;
    this.#fitted.set(false);
    this.#set(view, true);
  }

  /** The browser scrolls the stage to such a place too; only the figure moves here. */
  scrolled(): void {
    const stage = this.stage().nativeElement;
    if (stage.scrollLeft !== 0 || stage.scrollTop !== 0) stage.scrollTo(0, 0);
  }

  wheel(event: WheelEvent): void {
    event.preventDefault();
    this.zoomBy(
      wheelFactor(event.deltaY, event.deltaMode, event.ctrlKey),
      this.#local(event),
      false,
    );
  }

  down(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    this.#pointers.set(event.pointerId, this.#local(event));
    if (this.#pointers.size === 1) {
      this.#pressedAt = this.#local(event);
      this.#moved = false;
    }
  }

  move(event: PointerEvent): void {
    const last = this.#pointers.get(event.pointerId);
    if (last === undefined) return;
    const now = this.#local(event);
    const stage = this.stage().nativeElement;
    if (this.#pointers.size >= 2) {
      const [first, second] = [...this.#pointers.entries()];
      if (first === undefined || second === undefined) return;
      const before: [Point, Point] = [first[1], second[1]];
      this.#pointers.set(event.pointerId, now);
      const after = [...this.#pointers.values()];
      this.#moved = true;
      this.#fitted.set(false);
      this.#set(
        pinch(
          this.view(),
          before,
          [after[0] ?? now, after[1] ?? now],
          this.limits(),
        ),
        false,
      );
      return;
    }
    this.#pointers.set(event.pointerId, now);
    const start = this.#pressedAt ?? now;
    if (
      !this.#moved &&
      Math.hypot(now.x - start.x, now.y - start.y) <
        (event.pointerType === 'touch' ? TOUCH_THRESHOLD : DRAG_THRESHOLD)
    )
      return;
    if (!this.#moved) {
      // Only a drag captures the pointer: a press without one stays a click on what is under it (a linked node).
      this.#moved = true;
      if (stage.setPointerCapture !== undefined && stage.isConnected)
        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // The pointer is gone already.
        }
    }
    this.dragging.set(true);
    this.#pan(now.x - last.x, now.y - last.y, false);
  }

  up(event: PointerEvent): void {
    this.#pointers.delete(event.pointerId);
    if (this.#pointers.size === 0) this.dragging.set(false);
  }

  /** A click on a linked node follows it (after a drag none arrives; in comment mode the page's layer takes it). */
  click(event: MouseEvent): void {
    if (event.button !== 0 || event.shiftKey) return;
    this.#follow(event);
  }

  /** Enter on a linked node follows it, as on the page. */
  enter(event: Event): void {
    if (this.commenting()) return;
    this.#follow(event as KeyboardEvent);
  }

  #follow(event: MouseEvent | KeyboardEvent): boolean {
    if (this.figure.kind !== 'diagram' || !this.figure.followable) return false;
    const node =
      event.target instanceof Element
        ? event.target.closest('[data-ref]')
        : null;
    const ref = node?.getAttribute('data-ref');
    if (ref == null || !this.diagram()?.nativeElement.contains(node))
      return false;
    event.preventDefault();
    if (this.comments()?.settle() === false) return false;
    this.#ref.close({ ref, event });
    return true;
  }

  /**
   * The viewer's keys; no key goes on to the page behind it (its shortcuts), but Tab, `n` and `p` (from thread to
   * thread, here among the figure's) and, in comment mode, Enter on a place. Ctrl, Cmd and Alt combinations stay the browser's.
   */
  key(event: KeyboardEvent): void {
    if (this.#passesOn(event.key)) return;
    event.stopPropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      event.preventDefault();
      const distance = ARROW_STEP * (event.shiftKey ? 3 : 1);
      this.#pan(arrow[0] * distance, arrow[1] * distance, true);
      return;
    }
    const run = this.#keys[event.key];
    if (run === undefined) return;
    event.preventDefault();
    run();
  }

  #passesOn(key: string): boolean {
    if (key === 'Tab') return true;
    if (key === 'Enter') return this.commenting();
    return (key === 'n' || key === 'p') && this.comments() !== null;
  }

  readonly #keys: Readonly<Record<string, () => void>> = {
    Escape: () => {
      if (this.comments()?.escape() !== true) this.close();
    },
    c: () => this.comments()?.toggle(),
    '+': () => this.zoomBy(ZOOM_STEP),
    '=': () => this.zoomBy(ZOOM_STEP),
    '-': () => this.zoomBy(1 / ZOOM_STEP),
    _: () => this.zoomBy(1 / ZOOM_STEP),
    '0': () => this.fit(true),
  };

  close(): void {
    if (this.comments()?.settle() === false) return;
    this.#ref.close();
  }
}

/**
 * Opens the viewer over the whole screen (CDK dialog: focus trapped, given back to `origin`) and answers the
 * linked node activated in it, if any.
 */
export const openFigureViewer = (
  injector: Injector,
  figure: Figure,
  origin: HTMLElement,
): Promise<FigureFollow | undefined> => {
  const ref = injector
    .get(Dialog)
    .open<FigureFollow, Figure, FigureViewerComponent>(FigureViewerComponent, {
      data: figure,
      width: '100vw',
      height: '100dvh',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      backdropClass: ['bg-scrim'],
      panelClass: ['cb-figure-viewer'],
      ariaLabel: `${figure.label}, large`,
      autoFocus: '[data-autofocus]',
      restoreFocus: origin,
    });
  return new Promise((resolve) => {
    ref.closed.subscribe((result) => resolve(result));
  });
};
