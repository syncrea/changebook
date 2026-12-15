import {
  Directive,
  inject,
  effect,
  input,
  inputBinding,
  output,
  outputBinding,
  ViewContainerRef,
  type ComponentRef,
} from '@angular/core';
import type {
  Reference,
  ReferenceKind,
  VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { LoadedFiles } from '../../data/file-parts.store';
import { PANE_CONTENT, type PaneContentOutputs } from './pane-content';

/**
 * Renders the pane content component for a reference's kind (`PANE_CONTENT`) in place, with the pane's data as
 * its inputs and its outputs passed on. The component is made again only when the kind changes.
 *
 * ```html
 * <ng-container appPaneContentHost [kind]="…" [reference]="…" … (openReference)="…" (reveal)="…" />
 * ```
 */
@Directive({ selector: '[appPaneContentHost]' })
export class PaneContentHostDirective {
  readonly kind = input.required<ReferenceKind>();
  readonly reference = input.required<string>();
  readonly parsed = input.required<Reference>();
  readonly index = input.required<VersionIndex>();
  readonly files = input.required<LoadedFiles>();
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly threads = input.required<readonly Thread[]>();

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly reveal = output<string>();

  constructor() {
    effect(() => {
      const kind = this.kind();
      if (kind === this.#shown) return;
      this.#shown = kind;
      void this.#show(kind);
    });
  }

  readonly #container = inject(ViewContainerRef);
  #shown: ReferenceKind | undefined;
  #ref: ComponentRef<unknown> | undefined;

  async #show(kind: ReferenceKind): Promise<void> {
    const type = await PANE_CONTENT[kind]();
    if (this.#shown !== kind) return;
    this.#ref?.destroy();
    this.#container.clear();
    this.#ref = this.#container.createComponent(type, {
      bindings: [
        inputBinding('reference', this.reference),
        inputBinding('parsed', this.parsed),
        inputBinding('index', this.index),
        inputBinding('files', this.files),
        inputBinding('bundleId', this.bundleId),
        inputBinding('version', this.version),
        inputBinding('threads', this.threads),
        outputBinding<PaneContentOutputs['openReference']>(
          'openReference',
          (value) => this.openReference.emit(value),
        ),
        outputBinding<string>('reveal', (place) => this.reveal.emit(place)),
      ],
    });
  }
}
