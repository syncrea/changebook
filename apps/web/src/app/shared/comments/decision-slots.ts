import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  inject,
  Injector,
  signal,
  type ComponentRef,
  type Signal,
} from '@angular/core';
import type { Option } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import { decisionOn, ThreadsStore } from '../../data/threads.store';
import { Toasts } from '../toasts';
import { DECISION_ATTR, OPTIONS_ATTR } from '../render-markdown';
import { DecisionControlComponent } from './decision-control.component';
import { attrSelector, TARGET_ATTR, textOf, UI_ATTR } from './dom';
import { inOverlay } from './page-marks';

/** What the decision controls show right now. */
export interface DecisionsState {
  /** Every thread placed into the version shown (resolved ones too: an answered decision shows its pick). */
  readonly threads: readonly Thread[];
  /** Targets whose pick is on its way. */
  readonly busy: ReadonlySet<string>;
}

/** What the decision controls ask of the comment layer. */
export interface DecisionsHost {
  readonly document: Document;
  readonly environment: EnvironmentInjector;
  readonly injector: Injector;
  readonly appRef: ApplicationRef;
  /** An option of the decision at `target` was picked. */
  readonly pick: (target: string, option: string) => void;
  /** "Add a note" on the draft pick of `target`; `at` is the control. */
  readonly note: (target: string, at: Element) => void;
}

interface Control {
  readonly host: HTMLElement;
  readonly ref: ComponentRef<DecisionControlComponent>;
  /** The slot's options as read from its attribute, and that attribute. */
  readonly raw: string;
  readonly options: readonly Option[];
}

const readOptions = (raw: string): readonly Option[] => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (o): o is Option =>
            typeof o === 'object' &&
            o !== null &&
            typeof (o as Option).id === 'string' &&
            typeof (o as Option).label === 'string',
        )
      : [];
  } catch {
    return [];
  }
};

/**
 * Fills every decision slot (`data-cb-decision`, made by `renderMarkdown` in place of an option list) with the
 * control of add-list-items-and-quick-decisions D8, an Angular component made into the slot, and keeps it in step
 * with the threads store as {@link PageMarks} keeps the pins. {@link sync} is idempotent: inputs are only set anew
 * when they differ, so the layer can run it on every change of the page.
 */
export class DecisionSlots {
  readonly #controls = new Map<Element, Control>();

  constructor(private readonly host: DecisionsHost) {}

  sync(state: DecisionsState): void {
    const slots = [
      ...this.host.document.querySelectorAll<HTMLElement>(`[${DECISION_ATTR}]`),
    ].filter((slot) => !inOverlay(slot));
    for (const [slot, control] of this.#controls)
      if (!slot.isConnected || !slots.includes(slot as HTMLElement)) {
        this.#drop(control);
        this.#controls.delete(slot);
      }
    for (const slot of slots) {
      const target = slot.getAttribute(DECISION_ATTR) ?? '';
      const raw = slot.getAttribute(OPTIONS_ATTR) ?? '[]';
      let control = this.#controls.get(slot);
      if (control !== undefined && control.raw !== raw) {
        this.#drop(control);
        control = undefined;
      }
      control ??= this.#make(slot, target, raw);
      const { ref } = control;
      ref.setInput('options', control.options);
      ref.setInput('thread', decisionOn(state.threads, target));
      ref.setInput('busy', state.busy.has(target));
      ref.setInput('question', this.#question(slot, target));
    }
  }

  /** Removes every control. */
  clear(): void {
    for (const control of this.#controls.values()) this.#drop(control);
    this.#controls.clear();
  }

  /** The words the control's group is named by: its target's text (the item's question). */
  #question(slot: Element, target: string): string {
    const element = slot.closest(attrSelector(TARGET_ATTR, target));
    const text = element === null ? '' : textOf(element).trim();
    return text.length > 120 ? `${text.slice(0, 119)}…` : text;
  }

  #make(slot: HTMLElement, target: string, raw: string): Control {
    const host = this.host.document.createElement('div');
    host.setAttribute(UI_ATTR, 'decision');
    slot.append(host);
    const ref = createComponent(DecisionControlComponent, {
      environmentInjector: this.host.environment,
      elementInjector: this.host.injector,
      hostElement: host,
    });
    ref.instance.pick.subscribe((option) => this.host.pick(target, option));
    ref.instance.note.subscribe(() => this.host.note(target, host));
    this.host.appRef.attachView(ref.hostView);
    const control = { host, ref, raw, options: readOptions(raw) };
    this.#controls.set(slot, control);
    return control;
  }

  #drop(control: Control): void {
    this.host.appRef.detachView(control.ref.hostView);
    control.ref.destroy();
    control.host.remove();
  }
}

/** Picking options of quick decisions, for the comment layer. */
export interface Decide {
  /** Picks `option` at `target` (D8): a draft, a change of it, or, the picked one again, its withdrawal with Undo. */
  readonly pick: (target: string, option: string) => Promise<void>;
  /** The targets whose pick is on its way (their controls wait). */
  readonly busy: Signal<ReadonlySet<string>>;
}

/** {@link Decide} on the change page's threads; says refusals in a toast. Call in an injection context. */
export const injectDecide = (): Decide => {
  const threads = inject(ThreadsStore);
  const toasts = inject(Toasts);
  const busy = signal<ReadonlySet<string>>(new Set());
  const pick = async (target: string, option: string): Promise<void> => {
    if (busy().has(target)) return;
    busy.update((all) => new Set([...all, target]));
    const answer = await threads.decide(target, option);
    busy.update((all) => new Set([...all].filter((t) => t !== target)));
    if (!answer.ok) {
      toasts.show(answer.error.message);
      return;
    }
    if (answer.value.kind !== 'withdrawn') return;
    const gone = answer.value.thread;
    toasts.show('Pick withdrawn.', [
      {
        label: 'Undo',
        run: () =>
          void threads
            .create({
              target,
              body: gone.body,
              draft: true,
              choice: gone.choice?.option ?? option,
            })
            .then((again) => {
              if (!again.ok) toasts.show(again.error.message);
            }),
      },
    ]);
  };
  return { pick, busy: busy.asReadonly() };
};
