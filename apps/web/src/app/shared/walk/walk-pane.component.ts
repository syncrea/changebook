import {
  Component,
  computed,
  inject,
  Injector,
  input,
  output,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  formatReference,
  locateReference,
  type Reference,
  type VersionIndex,
} from '@changebook/format';
import { apiPaths, type Thread } from '@changebook/format/contract';

import { openFigure, VIEW_LARGE_CLASSES } from '../figure/figure';
import { IconComponent } from '../icon.component';
import type { LoadedFiles } from '../../data/file-parts.store';
import type { PaneContentOutputs } from '../pane/pane-content';
import {
  renderMarkdown,
  trustHtml,
  type MarkdownOptions,
} from '../render-markdown';
import { RefLinksDirective, type RefRequest } from './ref-links.directive';
import { WalkBlockComponent } from './walk-block.component';
import { stepViewsOf, type BlockView } from './walk-view';

/** What the pane shows of a walkthrough place. */
type WalkTarget =
  | {
      readonly kind: 'blocks';
      readonly heading: string | null;
      readonly blocks: readonly BlockView[];
      /** The part of a block to mark: a node, message, note, table row or list item. */
      readonly part: string | null;
    }
  | { readonly kind: 'image'; readonly src: string; readonly path: string }
  | {
      readonly kind: 'bundle';
      readonly title: string;
      readonly summary: string;
    }
  | { readonly kind: 'missing' };

const walkTarget = (
  index: VersionIndex,
  parsed: Extract<Reference, { kind: 'walk' }>,
): WalkTarget => {
  const step = stepViewsOf(index.walkthrough).find(
    (s) => s.slug === parsed.step,
  );
  if (step === undefined) return { kind: 'missing' };
  const block =
    parsed.block === undefined
      ? undefined
      : `walk:${step.slug}/${parsed.block}`;
  return {
    kind: 'blocks',
    heading: block === undefined && step.number > 0 ? step.heading : null,
    blocks:
      block === undefined
        ? step.blocks
        : step.blocks.filter((b) => b.target === block),
    part:
      parsed.node === undefined &&
      parsed.part === undefined &&
      parsed.item === undefined
        ? null
        : formatReference(parsed),
  };
};

/** What the pane shows for a reference of this pane's kinds in a version. */
export const walkTargetOf = (
  index: VersionIndex,
  parsed: Reference,
  reference: string,
  assetUrl: (path: string) => string,
): WalkTarget => {
  if (!locateReference(index, reference).ok) return { kind: 'missing' };
  switch (parsed.kind) {
    case 'asset':
      return { kind: 'image', path: parsed.path, src: assetUrl(parsed.path) };
    case 'bundle':
      return {
        kind: 'bundle',
        title: index.bundle?.title ?? '',
        summary: index.bundle?.summary ?? '',
      };
    case 'walk':
      return walkTarget(index, parsed);
    default:
      return { kind: 'missing' };
  }
};

/**
 * The context pane's content for a place of the walkthrough (`walk:`), an image (`asset:`) or the change as a
 * whole (`bundle`): the step or block rendered as in the story, a node's diagram with the node marked, the image.
 * References inside open in the pane in turn. Pure: the pane's inputs and outputs (`pane/pane-content.ts`).
 */
@Component({
  selector: 'app-walk-pane',
  imports: [IconComponent, RefLinksDirective, WalkBlockComponent],
  host: { class: 'block px-5 py-4' },
  template: `
    @switch (target().kind) {
      @case ('blocks') {
        <div
          class="text-ui text-story"
          appRefLinks
          [activeRef]="activePart()"
          (openRef)="open($event)"
        >
          @if (heading(); as h) {
            <h3 class="m-0 mb-3 text-title text-ink" [innerHTML]="h"></h3>
          }
          @for (block of blocks(); track block.target) {
            <app-walk-block [block]="block" [options]="options()" />
          }
        </div>
      }
      @case ('image') {
        <span class="group/figure relative block w-fit max-w-full">
          <img
            class="block h-auto max-w-full rounded-card border border-hairline"
            [src]="image()?.src"
            [alt]="image()?.path"
          />
          <button
            type="button"
            data-cb-ui="view-large"
            title="View large"
            [class]="viewLargeClasses"
            [attr.aria-label]="'View large: ' + image()?.path"
            (click)="viewLarge($event)"
          >
            <app-icon name="view-large" />
          </button>
        </span>
      }
      @case ('bundle') {
        <h3 class="m-0 mb-2 text-title text-ink">{{ bundle()?.title }}</h3>
        <p class="m-0 text-ui text-story" [innerHTML]="bundleSummary()"></p>
      }
      @default {
        <p class="m-0 text-note text-mist">
          This place is not in this version.
        </p>
      }
    }
  `,
})
export class WalkPaneComponent {
  readonly #sanitizer = inject(DomSanitizer);
  readonly #injector = inject(Injector);
  readonly viewLargeClasses = VIEW_LARGE_CLASSES;

  readonly reference = input.required<string>();
  readonly parsed = input.required<Reference>();
  readonly index = input.required<VersionIndex>();
  /** Unused here: these targets are not files. */
  readonly files = input.required<LoadedFiles>();
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly threads = input.required<readonly Thread[]>();

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly reveal = output<string>();

  readonly options = computed<MarkdownOptions>(() => {
    const index = this.index();
    const id = this.bundleId();
    const n = this.version();
    return {
      assetUrl: (path: string) => apiPaths.versionFile(id, n, `assets/${path}`),
      resolves: (ref: string) => locateReference(index, ref).ok,
    };
  });

  readonly target = computed(() =>
    walkTargetOf(
      this.index(),
      this.parsed(),
      this.reference(),
      this.options().assetUrl ?? ((path) => path),
    ),
  );

  readonly blocks = computed(() => {
    const target = this.target();
    return target.kind === 'blocks' ? target.blocks : [];
  });

  readonly heading = computed(() => {
    const target = this.target();
    return target.kind === 'blocks' && target.heading !== null
      ? trustHtml(
          this.#sanitizer,
          renderMarkdown(target.heading, { ...this.options(), inline: true }),
        )
      : null;
  });

  /** A part opened in the pane is marked in its block like an open reference. */
  readonly activePart = computed(() => {
    const target = this.target();
    return target.kind === 'blocks' ? target.part : null;
  });

  readonly image = computed(() => {
    const target = this.target();
    return target.kind === 'image' ? target : null;
  });

  readonly bundle = computed(() => {
    const target = this.target();
    return target.kind === 'bundle' ? target : null;
  });

  readonly bundleSummary = computed(() => {
    const bundle = this.bundle();
    return bundle === null
      ? null
      : trustHtml(
          this.#sanitizer,
          renderMarkdown(bundle.summary, { ...this.options(), inline: true }),
        );
  });

  open(request: RefRequest): void {
    this.openReference.emit({
      ref: request.ref,
      ...(request.event instanceof MouseEvent ? { event: request.event } : {}),
    });
  }

  /** Opens the image full screen. */
  viewLarge(event: MouseEvent): void {
    const image = this.image();
    if (image === null) return;
    void openFigure(
      this.#injector,
      { kind: 'image', label: image.path, src: image.src },
      event.currentTarget as HTMLElement,
    );
  }
}
