import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import {
  formatReference,
  locateReference,
  parseTarget,
  type Reference,
  type VersionIndex,
} from '@changebook/format';
import { apiPaths, type Thread } from '@changebook/format/contract';

import type { LoadedFiles } from '../../data/file-parts.store';
import type { PaneContentOutputs } from '../pane/pane-content';
import { DocSectionComponent } from './doc-section.component';
import {
  capabilityView,
  docView,
  sectionRange,
  taskSection,
  type RequirementView,
  type SectionView,
} from './openspec-view';
import type { MarkdownOptions } from '../render-markdown';
import { RequirementCardComponent } from './requirement-card.component';

/** What the pane shows for a `spec:` or `openspec:` reference. */
export type SpecPaneBody =
  | {
      readonly kind: 'requirements';
      readonly requirements: readonly RequirementView[];
    }
  | { readonly kind: 'sections'; readonly sections: readonly SectionView[] }
  | { readonly kind: 'missing'; readonly reason: string };

/** The place an item or a table row is in: its section, task, requirement or scenario; any other reference itself. */
const holderOf = (reference: string): string => {
  const parsed = parseTarget(reference);
  if (
    !parsed.ok ||
    (parsed.value.kind !== 'spec' && parsed.value.kind !== 'openspec')
  )
    return reference;
  const { item: _item, part: _part, ...holder } = parsed.value;
  return formatReference(holder);
};

/** The body for a reference in a version's index (pure, for the pane and its spec). */
export const specPaneBody = (
  index: VersionIndex,
  reference: string,
): SpecPaneBody => {
  const asked = locateReference(index, reference);
  const target = asked.ok ? locateReference(index, holderOf(reference)) : asked;
  if (!target.ok) return { kind: 'missing', reason: target.error.reason };
  const canonical = target.value.ref;
  const openspec = index.openspec;
  const spec = /^spec:([^#]+)(?:#([^/]+))?/.exec(canonical);
  if (spec !== null) {
    const delta = openspec?.specs.find((s) => s.capability === spec[1]);
    if (delta === undefined) return { kind: 'missing', reason: canonical };
    const view = capabilityView(delta);
    const requirement = spec[2];
    return {
      kind: 'requirements',
      requirements:
        requirement === undefined
          ? view.requirements
          : view.requirements.filter(
              (r) => r.ref === `${view.ref}#${requirement}`,
            ),
    };
  }
  const doc = /^openspec:(proposal|design|tasks)(?:#(.+))?$/.exec(canonical);
  const document = openspec?.documents.find((d) => d.name === doc?.[1]);
  if (doc === null || document === undefined)
    return { kind: 'missing', reason: canonical };
  const view = docView(document);
  const anchor = doc[2];
  if (anchor === undefined)
    return { kind: 'sections', sections: view.sections };
  if (target.value.kind === 'task') {
    const section = taskSection(view, anchor);
    return {
      kind: 'sections',
      sections: section === undefined ? [] : [section],
    };
  }
  return { kind: 'sections', sections: sectionRange(view, anchor) };
};

/**
 * The context pane's body for `spec:` and `openspec:` references (add-web D3, D7): a requirement with its
 * scenarios (the referenced scenario lit), a whole delta spec, a design decision or any section of the proposal,
 * design or tasks with its subsections, a task in its group (lit), or a whole document. The pane's frame shows the
 * head and "Referenced by" above it. Pure: inputs and outputs only (`pane/pane-content.ts`).
 */
@Component({
  selector: 'app-spec-pane',
  imports: [DocSectionComponent, RequirementCardComponent],
  host: { class: 'block' },
  template: `
    @let b = body();
    @switch (b.kind) {
      @case ('requirements') {
        @for (requirement of b.requirements; track requirement.ref) {
          <app-requirement-card
            class="border-b border-seam last:border-b-0"
            [requirement]="requirement"
            [options]="options()"
            [lit]="lit()"
            [openRef]="place()"
            (openReference)="openReference.emit($event)"
          />
        }
      }
      @case ('sections') {
        <div class="px-5 pt-4 pb-6 text-ui leading-relaxed text-charcoal">
          @for (section of b.sections; track section.ref) {
            <app-doc-section
              [section]="section"
              [options]="options()"
              [lit]="lit()"
              [openRef]="place()"
              (openReference)="openReference.emit($event)"
            />
          }
        </div>
      }
      @case ('missing') {
        <p class="m-0 px-5 py-4 text-note text-mist">
          This reference does not resolve in this version: {{ b.reason }}
        </p>
      }
    }
  `,
})
export class SpecPaneComponent {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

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

  readonly body = computed(() => specPaneBody(this.index(), this.reference()));
  /** `asset:` images load from the version shown. */
  readonly options = computed<MarkdownOptions>(() => {
    const id = this.bundleId();
    const n = this.version();
    return {
      assetUrl: (path) => apiPaths.versionFile(id, n, `assets/${path}`),
    };
  });

  /** The referenced place as the index names it: an item or a table row takes the highlighter by it. */
  readonly place = computed(() => {
    const target = locateReference(this.index(), this.reference());
    return target.ok ? target.value.ref : null;
  });

  /** The scenario or task the reference points at: it takes the highlighter. */
  readonly lit = computed(() => {
    const target = locateReference(this.index(), this.reference());
    return target.ok &&
      (target.value.kind === 'scenario' || target.value.kind === 'task')
      ? target.value.ref
      : null;
  });

  constructor() {
    afterRenderEffect(() => {
      const place = this.place();
      // The start of a requirement, a section or a document is in view already.
      if (place === null || (this.lit() === null && !place.includes('~')))
        return;
      const element = this.#host.nativeElement.querySelector(
        `[data-cb-target="${CSS.escape(place)}"]`,
      );
      if (typeof element?.scrollIntoView === 'function')
        element.scrollIntoView({ block: 'nearest' });
    });
  }
}
