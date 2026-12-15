import { InjectionToken, type Type } from '@angular/core';
import type { Thread } from '@changebook/format/contract';

import { DockedThreadComponent } from './docked-thread.component';

/**
 * What a docked-thread component gets (add-web D9, "docked under their line"): the open threads that end on one
 * line (or sit on a hunk or the whole file) and that place's comment target. A docking component declares these
 * as inputs and renders the cards; the diff gives it a full-width row on Wash under the line.
 */
export interface ThreadDockInputs {
  readonly threads: readonly Thread[];
  /** The target of the line (`patch:src/a.ts#L22`), the hunk or the file the threads dock at. */
  readonly target: string;
}

/**
 * The component that renders docked threads in a diff's docking slots (the Changes tab and the context pane).
 * The comment builder provides its own thread card here, with the inputs of {@link ThreadDockInputs}
 * (`{ provide: THREAD_DOCK, useValue: ItsComponent }` on the change page or in the app config). Without a
 * provider, {@link DockedThreadComponent} shows a read-only card.
 */
export const THREAD_DOCK = new InjectionToken<Type<unknown>>('THREAD_DOCK', {
  providedIn: 'root',
  factory: () => DockedThreadComponent,
});
