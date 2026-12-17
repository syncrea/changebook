import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import type { Reference, VersionIndex } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { LoadedFiles } from '../../data/file-parts.store';
import type { BacklinkRow, PaneHeading } from '../../data/references';
import { homeTabOf, isContextReference } from '../../data/references';
import { ButtonDirective } from '../../shared/button.directive';
import { IconComponent } from '../../shared/icon.component';
import type { IconName } from '../../shared/icons';
import { PaneContentHostDirective } from '../../shared/pane/pane-content-host.directive';
import type { PaneContentOutputs } from '../../shared/pane/pane-content';
import { ReferencedByComponent } from './referenced-by.component';

const KIND_ICONS: Readonly<Record<Reference['kind'], IconName>> = {
  patch: 'diff',
  code: 'code',
  spec: 'spec',
  openspec: 'design',
  walk: 'walkthrough',
  asset: 'image',
  bundle: 'walkthrough',
};

const TAB_LABELS = {
  walkthrough: 'Walkthrough',
  changes: 'Changes',
  spec: 'Spec',
  feedback: 'Feedback',
} as const;

/**
 * The context pane (add-web D3): a sheet beside the story with a head (kind icon, mono address, subtitle, Copy
 * reference, Open in its tab, close), "Referenced by", then the target's content (`PANE_CONTENT` by kind). At
 * 1280 px and wider it sits in the third column and its left edge drags to resize; below it floats over the story;
 * on phones it is a bottom sheet with a grab handle (the page draws the scrim).
 */
@Component({
  selector: 'app-context-pane',
  imports: [
    ButtonDirective,
    IconComponent,
    PaneContentHostDirective,
    ReferencedByComponent,
  ],
  host: {
    class:
      'sheet flex flex-col overflow-hidden ' +
      'wide:sticky wide:top-bar-5 wide:max-h-below-bar-10 ' +
      'max-wide:fixed max-wide:top-16 max-wide:right-4 max-wide:bottom-4 max-wide:z-30 max-wide:w-[min(var(--spacing-floating-pane),calc(100vw-120px))] max-wide:shadow-float ' +
      'max-phone:inset-x-0 max-phone:top-auto max-phone:bottom-0 max-phone:h-[68dvh] max-phone:w-auto max-phone:rounded-b-none max-phone:rounded-t-bottom-sheet max-phone:shadow-lift max-phone:motion-safe:animate-sheet-up',
    role: 'complementary',
    'data-cb-composer-area': '',
    '[attr.aria-label]': '"Reference " + reference()',
  },
  template: `
    <div
      class="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize max-wide:hidden"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the pane"
      tabindex="0"
      (pointerdown)="startResize($event)"
      (keydown.arrowleft)="nudge(24)"
      (keydown.arrowright)="nudge(-24)"
      (dblclick)="widthChange.emit(null)"
    ></div>
    <div
      class="mx-auto mt-2 hidden h-1 w-9 shrink-0 rounded-full bg-edge max-phone:block"
      aria-hidden="true"
    ></div>
    <div
      class="flex shrink-0 items-center gap-2.5 border-b border-seam py-3 pr-3 pl-4 max-phone:pt-2"
    >
      <span
        class="grid size-7.5 shrink-0 place-items-center rounded-control bg-inset text-graphite"
      >
        <app-icon [name]="icon()" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="truncate font-mono text-button font-strong text-ink">
          {{ heading().title }}
        </div>
        <div
          class="truncate text-label"
          [class]="heading().found ? 'text-mist' : 'text-del-text'"
        >
          {{ heading().subtitle }}
        </div>
      </div>
      <div class="flex shrink-0 gap-0.5">
        <button
          type="button"
          appButton
          size="icon-sm"
          variant="ghost"
          title="Copy reference"
          aria-label="Copy reference"
          (click)="copyReference.emit(reference())"
        >
          <app-icon name="copy" />
        </button>
        @if (hasTab()) {
          <button
            type="button"
            appButton
            variant="ghost"
            size="compact"
            (click)="openInTab.emit(reference())"
          >
            <app-icon name="open-tab" /><span class="max-phone:hidden"
              >Open in {{ tabLabel() }}</span
            >
          </button>
        }
        <button
          type="button"
          appButton
          size="icon-sm"
          variant="ghost"
          title="Close (Esc)"
          aria-label="Close the pane"
          aria-keyshortcuts="Escape"
          (click)="closePane.emit()"
        >
          <app-icon name="close" />
        </button>
      </div>
    </div>
    <!-- Its own scroller: nothing in it sits below the window's sticky bar. -->
    <div class="min-h-0 flex-1 overflow-auto overscroll-contain [--bar-h:0px]">
      <app-referenced-by [rows]="backlinks()" (reveal)="reveal.emit($event)" />
      <ng-container
        appPaneContentHost
        [kind]="parsed().kind"
        [reference]="reference()"
        [parsed]="parsed()"
        [index]="index()"
        [files]="files()"
        [bundleId]="bundleId()"
        [version]="version()"
        [threads]="threads()"
        (openReference)="openReference.emit($event)"
        (reveal)="reveal.emit($event)"
      />
    </div>
    <div
      class="shrink-0 border-t border-seam bg-wash p-3 empty:hidden"
      data-cb-composer
    ></div>
  `,
})
export class ContextPaneComponent {
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly reference = input.required<string>();
  readonly parsed = input.required<Reference>();
  readonly heading = input.required<PaneHeading>();
  readonly backlinks = input.required<readonly BacklinkRow[]>();
  readonly index = input.required<VersionIndex>();
  readonly files = input.required<LoadedFiles>();
  readonly bundleId = input.required<string>();
  readonly version = input.required<number>();
  readonly threads = input.required<readonly Thread[]>();

  readonly closePane = output();
  readonly copyReference = output<string>();
  readonly openInTab = output<string>();
  readonly reveal = output<string>();
  readonly openReference = output<PaneContentOutputs['openReference']>();
  /** A new width in px from dragging its edge; null to go back to the default. */
  readonly widthChange = output<number | null>();

  readonly icon = computed(() => KIND_ICONS[this.parsed().kind]);
  /** A context file has no diff in Changes: the pane is its one place (add-plan-phase D6). */
  readonly hasTab = computed(
    () => !isContextReference(this.index(), this.parsed()),
  );
  readonly tabLabel = computed(() => TAB_LABELS[homeTabOf(this.parsed().kind)]);

  startResize(event: PointerEvent): void {
    event.preventDefault();
    const handle = event.target as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = this.#host.nativeElement.getBoundingClientRect().width;
    const move = (moved: PointerEvent): void =>
      this.widthChange.emit(startWidth + (startX - moved.clientX));
    const end = (): void => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  nudge(by: number): void {
    this.widthChange.emit(
      this.#host.nativeElement.getBoundingClientRect().width + by,
    );
  }
}
