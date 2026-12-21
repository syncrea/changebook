import {
  afterRenderEffect,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import type { Diagram } from '@changebook/format';

import { openFigure, VIEW_LARGE_CLASSES } from '../figure/figure';
import { IconComponent } from '../icon.component';
import { trustSvg } from '../render-markdown';
import { fitAreas } from './diagram-parts';
import { renderDiagram } from './mermaid';
import { RefLinksDirective } from './ref-links.directive';

type Shown =
  | { readonly state: 'rendering' }
  | { readonly state: 'done'; readonly svg: SafeHtml }
  | { readonly state: 'failed'; readonly error: string };

/**
 * A Mermaid diagram of the walkthrough (add-web D5), rendered lazily: the figure with the SVG, its parts marked
 * as targets and its `click` nodes as links (`data-ref`; the surrounding `appRefLinks` opens them), and a caption
 * when some boxes link. A source Mermaid refuses shows the error and the source; the figure stays a target.
 * "View large" opens the same SVG full screen (DESIGN.md "Figures"); a linked node activated there is followed
 * through the surrounding `appRefLinks`, as a click on the page would be.
 */
@Component({
  selector: 'app-walk-diagram',
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    <figure
      class="group/figure relative m-0 overflow-hidden rounded-card border border-hairline bg-paper"
    >
      @switch (shown().state) {
        @case ('done') {
          <button
            type="button"
            data-cb-ui="view-large"
            title="View large"
            [class]="viewLargeClasses"
            [attr.aria-label]="'View large: ' + name()"
            (click)="viewLarge($event)"
          >
            <app-icon name="view-large" />
          </button>
          <div
            class="cb-diagram flex min-h-40 justify-center px-3 pt-4.5 pb-2.5 max-phone:justify-start max-phone:overflow-x-auto"
            [innerHTML]="svg()"
          ></div>
        }
        @case ('failed') {
          <div class="p-3" role="alert">
            <p class="m-0 mb-2 text-label text-del-text">
              This diagram did not render: {{ error() }}
            </p>
            <pre
              class="m-0 overflow-x-auto rounded-control bg-wash p-3 text-code text-ink"
              >{{ diagram().source }}</pre
            >
          </div>
        }
        @default {
          <div
            class="flex min-h-40 items-center justify-center text-label text-mist"
            role="status"
          >
            Drawing the diagram…
          </div>
        }
      }
      @if (linked()) {
        <figcaption
          class="flex items-center gap-2 border-t border-seam px-3.5 py-2.25 text-label text-mist"
        >
          <app-icon name="node" class="size-3.5" />
          Underlined boxes open their code or requirement.
        </figcaption>
      }
    </figure>
  `,
})
export class WalkDiagramComponent {
  readonly #sanitizer = inject(DomSanitizer);
  readonly #injector = inject(Injector);
  /** The content's reference links around the diagram (the walkthrough, the pane), which follow its nodes. */
  readonly #links = inject(RefLinksDirective, { optional: true });

  readonly viewLargeClasses = VIEW_LARGE_CLASSES;

  readonly diagram = input.required<Diagram>();
  /** The block's reference, `walk:<step>/<n>`. */
  readonly place = input.required<string>();
  /** Linked nodes: node id → canonical reference. */
  readonly links = input.required<Readonly<Record<string, string>>>();

  readonly shown = signal<Shown>({ state: 'rendering' });
  readonly svg = computed(() => {
    const shown = this.shown();
    return shown.state === 'done' ? shown.svg : null;
  });
  readonly error = computed(() => {
    const shown = this.shown();
    return shown.state === 'failed' ? shown.error : '';
  });
  /** What the diagram is called in the viewer and on its button: its block's label ("Diagram in step 2"), or "Diagram". */
  readonly name = input('Diagram');
  readonly linked = computed(
    () => this.shown().state === 'done' && Object.keys(this.links()).length > 0,
  );

  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterRenderEffect(() => {
      if (this.svg() !== null) fitAreas(this.#host.nativeElement);
    });
    effect((onCleanup) => {
      const diagram = this.diagram();
      const marks = { place: this.place(), links: this.links() };
      let current = true;
      onCleanup(() => (current = false));
      this.shown.set({ state: 'rendering' });
      void renderDiagram(diagram, marks).then((rendered) => {
        if (!current) return;
        this.shown.set(
          rendered.ok
            ? { state: 'done', svg: trustSvg(this.#sanitizer, rendered.svg) }
            : { state: 'failed', error: rendered.error },
        );
      });
    });
  }

  /** Opens the diagram full screen; a linked node activated there is followed as on the page. */
  viewLarge(event: MouseEvent): void {
    const svg = this.svg();
    if (svg === null) return;
    const origin = event.currentTarget as HTMLElement;
    const links = this.#links;
    void openFigure(
      this.#injector,
      {
        kind: 'diagram',
        label: this.name(),
        svg,
        followable: links !== null && this.linked(),
      },
      origin,
    ).then((follow) => {
      if (follow !== undefined) links?.request(follow.ref, follow.event);
    });
  }
}
