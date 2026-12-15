import { Component, input, output } from '@angular/core';

import { ButtonDirective } from './button.directive';
import { IconComponent } from './icon.component';
import type { Toast, ToastAction } from './toasts';

/** The toasts, stacked at the bottom left (ink, like the feedback bar); announced politely. */
@Component({
  selector: 'app-toast-stack',
  imports: [ButtonDirective, IconComponent],
  host: {
    class:
      'pointer-events-none fixed bottom-5 left-5 z-70 flex flex-col gap-2 max-phone:right-3 max-phone:bottom-3 max-phone:left-3',
    'aria-live': 'polite',
  },
  template: `
    @for (toast of toasts(); track toast.id) {
      <div
        class="pointer-events-auto flex items-center gap-3 rounded-card bg-ink py-2 pr-2 pl-4 text-button text-paper shadow-pop motion-safe:animate-rise"
        role="status"
      >
        <span class="min-w-0 flex-1">{{ toast.text }}</span>
        @for (action of toast.actions; track action.label) {
          <button
            type="button"
            class="h-7.5 rounded-control px-2.5 text-label font-medium text-paper hover:bg-paper/10"
            (click)="act.emit({ toast, action })"
          >
            {{ action.label }}
          </button>
        }
        <button
          type="button"
          appButton
          size="icon-sm"
          variant="ghost"
          class="text-bar-muted hover:bg-paper/10 hover:text-paper"
          aria-label="Close"
          (click)="dismiss.emit(toast.id)"
        >
          <app-icon name="close" class="size-3.5" />
        </button>
      </div>
    }
  `,
})
export class ToastStackComponent {
  readonly toasts = input.required<readonly Toast[]>();
  readonly act = output<{
    readonly toast: Toast;
    readonly action: ToastAction;
  }>();
  readonly dismiss = output<number>();
}
