import { Component, computed, input, output } from '@angular/core';
import { itemNumber } from '@changebook/format';

import type { BacklinkRow } from '../../data/references';
import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import type { PaneContentOutputs } from '../pane/pane-content';
import {
  OPERATION_LABELS,
  type RequirementView,
  type ScenarioView,
} from './openspec-view';
import type { MarkdownOptions } from '../render-markdown';
import { SpecBacklinksComponent } from './spec-backlinks.component';
import { SpecMarkdownDirective } from './spec-markdown.directive';

/** The operation badge's colours: the diff's family (added green, removed red), modified like a hunk. */
const OPERATION_CLASSES = {
  added: 'bg-add text-add-text',
  modified: 'bg-hunk text-hunk-text',
  removed: 'bg-del text-del-text',
  renamed: 'bg-inset text-graphite',
} as const;

const noBacklinks = (): readonly BacklinkRow[] => [];

/**
 * A requirement of a delta spec (D7): its operation badge, its name, its text with SHALL set strong, and its
 * scenarios with WHEN/THEN laid out. In the Spec tab (`framed`) it is a card with "Copy reference" on its heading
 * and back-links under the requirement and each scenario; in the pane it reads as a document with each scenario
 * in a box (the approved example). A `lit` scenario takes the highlighter. Requirement and scenarios are comment
 * targets (`data-cb-target`, D9).
 */
@Component({
  selector: 'app-requirement-card',
  imports: [
    ButtonDirective,
    IconComponent,
    SpecBacklinksComponent,
    SpecMarkdownDirective,
  ],
  host: { class: 'block' },
  template: `
    @let req = requirement();
    <article
      class="scroll-mt-bar-20 text-ui text-charcoal"
      [class]="
        framed()
          ? 'rounded-card border border-hairline bg-paper'
          : 'px-5 pt-4 pb-2'
      "
      [attr.data-cb-target]="req.ref"
      [attr.aria-label]="'Requirement ' + req.name"
    >
      <div [class]="framed() ? 'px-5 pt-4 pb-4 max-phone:px-4' : ''">
        <span
          class="mb-2 inline-block rounded-pill px-2 py-px text-tag font-semibold"
          [class]="operationClass()"
          >{{ operationLabel() }}</span
        >
        <div class="group/head flex items-start gap-2">
          <h3 class="m-0 min-w-0 flex-1 text-title text-ink" [id]="anchor()">
            <span class="font-normal text-mist">Requirement:</span>
            {{ req.name }}
          </h3>
          @if (framed()) {
            <button
              type="button"
              appButton
              size="icon-sm"
              variant="ghost"
              class="-mt-1 opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100 max-phone:opacity-100"
              title="Copy reference"
              [attr.aria-label]="'Copy reference ' + req.ref"
              (click)="copyReference.emit(req.ref)"
            >
              <app-icon name="copy" class="size-3.5" />
            </button>
          }
        </div>
        @if (req.body !== '') {
          <div
            class="mt-2 leading-relaxed"
            [appSpecMarkdown]="req.body"
            [options]="bodyOptions()"
            [normative]="true"
            [openRef]="openRef()"
            (openReference)="openReference.emit($event)"
          ></div>
        }
        @let reqLinks = framed() ? backlinks()(req.ref) : [];
        @if (reqLinks.length > 0) {
          <div class="mt-3">
            <app-spec-backlinks
              [rows]="reqLinks"
              (reveal)="reveal.emit($event)"
            />
          </div>
        }
      </div>
      @if (req.scenarios.length > 0) {
        <div [class]="framed() ? 'border-t border-seam' : 'mt-3'">
          @for (scenario of req.scenarios; track scenario.ref) {
            <section
              class="scroll-mt-bar-20 transition-[background-color] duration-(--app-move) ease-app"
              [class]="scenarioClass(scenario.ref)"
              [attr.data-cb-target]="scenario.ref"
              [attr.aria-label]="'Scenario ' + scenario.name"
            >
              <h4 class="m-0 mb-1.5 text-button font-semibold text-ink">
                <span class="font-normal text-mist">Scenario:</span>
                {{ scenario.name }}
              </h4>
              @if (scenario.steps.length > 0) {
                <dl class="m-0 flex flex-col gap-y-1 text-button">
                  @for (step of scenario.steps; track $index) {
                    <div
                      [class.cb-active]="
                        openRef() !== null &&
                        openRef() === stepRef(scenario, $index)
                      "
                      class="-mx-1 grid grid-cols-[3.25rem_1fr] gap-x-2.5 rounded-small px-1"
                      [attr.data-cb-target]="stepRef(scenario, $index)"
                    >
                      <dt
                        class="pt-px font-mono text-tag font-semibold tracking-wide text-mist"
                      >
                        {{ step.word }}
                      </dt>
                      <dd
                        class="m-0 min-w-0"
                        [appSpecMarkdown]="step.text"
                        [options]="inline()"
                        [openRef]="openRef()"
                        (openReference)="openReference.emit($event)"
                      ></dd>
                    </div>
                  }
                </dl>
              }
              @if (scenario.rest !== '') {
                <div
                  class="mt-2 text-button"
                  [appSpecMarkdown]="scenario.rest"
                  [options]="restOptions(scenario)"
                  [openRef]="openRef()"
                  (openReference)="openReference.emit($event)"
                ></div>
              }
              @let links = framed() ? backlinks()(scenario.ref) : [];
              @if (links.length > 0) {
                <div class="mt-2">
                  <app-spec-backlinks
                    [rows]="links"
                    (reveal)="reveal.emit($event)"
                  />
                </div>
              }
            </section>
          }
        </div>
      }
    </article>
  `,
})
export class RequirementCardComponent {
  readonly requirement = input.required<RequirementView>();
  readonly options = input.required<MarkdownOptions>();
  /** A card in the Spec tab (true) or a document in the pane (false). */
  readonly framed = input(false);
  /** The scenario (its reference) the open reference points at. */
  readonly lit = input<string | null>(null);
  readonly openRef = input<string | null>(null);
  readonly backlinks =
    input<(ref: string) => readonly BacklinkRow[]>(noBacklinks);

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly copyReference = output<string>();
  readonly reveal = output<string>();

  readonly operationLabel = computed(
    () => OPERATION_LABELS[this.requirement().operation],
  );
  readonly operationClass = computed(
    () => OPERATION_CLASSES[this.requirement().operation],
  );
  readonly anchor = computed(() => this.requirement().ref.split('#')[1] ?? '');
  readonly inline = computed<MarkdownOptions>(() => ({
    ...this.options(),
    inline: true,
  }));

  /** The requirement's own text: its items and table rows are targets of the requirement (D6). */
  readonly bodyOptions = computed<MarkdownOptions>(() => ({
    ...this.options(),
    target: this.requirement().ref,
    ...this.requirement().bodyRows,
  }));

  /**
   * A scenario's text besides its steps: its items and its table rows have the numbers the format gives them in the
   * scenario (what is nested under the first step is `~1.1`).
   */
  readonly #rest = computed(
    () =>
      new Map(
        this.requirement().scenarios.map((s) => [
          s.ref,
          {
            ...this.options(),
            target: s.ref,
            itemPaths: s.paths?.rest ?? [],
            ...s.rows,
          } satisfies MarkdownOptions,
        ]),
      ),
  );

  /** The reference of a step, or null when its number is not sure. */
  stepRef(scenario: ScenarioView, at: number): string | null {
    const path = scenario.paths?.steps[at];
    return path === undefined ? null : `${scenario.ref}~${itemNumber(path)}`;
  }

  restOptions(scenario: ScenarioView): MarkdownOptions {
    return this.#rest().get(scenario.ref) ?? this.options();
  }

  scenarioClass(ref: string): string {
    const lit = this.lit() === ref;
    if (this.framed())
      return `block border-t border-seam px-5 py-3 first:border-t-0 max-phone:px-4 last:rounded-b-card ${lit ? 'bg-mark-line' : ''}`;
    return `mb-2.5 block rounded-card border px-3 py-2.5 ${lit ? 'border-mark-edge bg-mark-line' : 'border-hairline bg-paper'}`;
  }
}
