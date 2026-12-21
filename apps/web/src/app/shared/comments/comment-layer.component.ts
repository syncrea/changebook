import { Dialog } from '@angular/cdk/dialog';
import {
  Overlay,
  type OverlayRef,
  type PositionStrategy,
} from '@angular/cdk/overlay';
import { DomPortalOutlet, TemplatePortal } from '@angular/cdk/portal';
import {
  ApplicationRef,
  Component,
  computed,
  DestroyRef,
  effect,
  EnvironmentInjector,
  inject,
  Injector,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import type { TextQuote } from '@changebook/format';
import type { Thread } from '@changebook/format/contract';
import { firstValueFrom } from 'rxjs';

import { ChangeStore } from '../../data/change.store';
import { CommentModeStore } from '../../data/comment-mode.store';
import { ReferenceService } from '../../data/reference.service';
import {
  decisionOn,
  openDecisions,
  placedTarget,
  ThreadsStore,
} from '../../data/threads.store';
import { VersionStore } from '../../data/version.store';
import { ButtonDirective } from '../button.directive';
import {
  ConfirmDialogComponent,
  type ConfirmData,
} from '../confirm-dialog.component';
import { openDialog } from '../dialog';
import { IconComponent } from '../icon.component';
import { ShortcutRegistry } from '../shortcuts';
import { Toasts } from '../toasts';
import { ComposerComponent, type ComposerCancel } from './composer.component';
import { composerDecision } from './decision-control.component';
import { DecisionSlots, injectDecide } from './decision-slots';
import { besideTarget, isPhone, keepInView } from './overlay-position';
import { composerDockOf, LABEL_ATTR, refOf, UI_ATTR } from './dom';
import { targetLabel } from './labels';
import { pinTargetOf } from './lines';
import { ownPinOf, pinGroupsOf, threadNumbers, type PinGroup } from './pins';
import { injectReviewFlow } from './review-flow';
import { injectThreadActions } from './thread-actions';
import { FeedbackBarComponent } from './feedback-bar.component';
import { inOverlay, PageMarks } from './page-marks';
import { TargetPicker } from './target-picker';
import { ThreadStackComponent } from './thread-stack.component';

/** What the composer is open for. */
interface Composing {
  readonly target: string;
  readonly element: Element;
  readonly label: string;
  readonly quote?: TextQuote;
  /** Docked in its container's slot (the context pane) instead of floating. */
  readonly docked: boolean;
  /** The note of a draft pick (D8): the composer edits this draft's body instead of adding a comment. */
  readonly draft?: Thread;
}

/** Where the composer is shown: a floating overlay, or a portal into a docking slot. */
interface ComposerHost {
  dispose(): void;
  updatePosition(): void;
}

/**
 * Comment mode and the comments on the page (add-web D9), placed once by the change page. It works only from the
 * attribute convention of apps/web/README.md "Comment targets and docking": every element with `data-cb-target`
 * is a target, `data-cb-pin` marks where its pin goes, and `data-cb-dock` is where a diff docks the threads of a
 * line. While comment mode is on it outlines and labels the innermost target under the pointer or focus, captures
 * clicks (links do not navigate; Alt-click still does), picks diff ranges by drag, Shift-click or Shift+arrows,
 * turns a selection inside one target into a quote, gives targets `tabindex="0"`, and shows the banner. Always:
 * pins on targets with threads, quote highlights, the thread popover, docked threads, `n`/`p`, the floating
 * Comment button for a selection, the feedback bar, and `?thread=`.
 */
@Component({
  selector: 'app-comment-layer',
  imports: [
    ButtonDirective,
    ComposerComponent,
    FeedbackBarComponent,
    IconComponent,
    ThreadStackComponent,
  ],
  host: { [UI_ATTR]: '', class: 'contents' },
  template: `
    @if (picker.label(); as l) {
      <div
        class="pointer-events-none fixed z-50 -translate-y-full rounded-small rounded-bl-none bg-pencil px-1.75 py-1 text-tag leading-none font-strong whitespace-nowrap text-paper"
        [style.left.px]="l.x"
        [style.top.px]="l.y"
        aria-hidden="true"
      >
        {{ l.text }}
      </div>
    }

    @if (picker.floating(); as f) {
      <button
        type="button"
        appButton
        variant="pencil"
        size="sm"
        class="fixed z-50 shadow-pop motion-safe:animate-pop"
        [style.left.px]="f.x"
        [style.top.px]="f.y"
        (mousedown)="$event.preventDefault()"
        (click)="picker.commentSelection()"
      >
        <app-icon name="comment" class="size-3.5" />Comment
      </button>
    }

    <app-feedback-bar
      [commenting]="mode.on()"
      [drafts]="draftCount()"
      [openDecisions]="openDecisionCount()"
      (review)="review()"
      (done)="mode.set(false)"
    />

    <ng-template #composerTemplate>
      @if (composing(); as c) {
        <app-composer
          [docked]="c.docked"
          [label]="c.label"
          [quote]="c.quote"
          [busy]="saving()"
          [error]="saveError()"
          [initial]="c.draft?.body ?? ''"
          [decision]="composerDecision(c.draft)"
          (add)="save($event.body, $event.draft)"
          (dismiss)="cancelComposer($event)"
        />
      }
    </ng-template>

    <ng-template #popoverTemplate>
      @if (popover(); as p) {
        <app-thread-stack
          class="max-h-[min(70dvh,calc(100dvh-var(--keyboard,0px)-24px))] overflow-auto p-px"
          [threads]="p.threads"
          [bundleId]="change.id() ?? ''"
          [where]="p.where"
          (act)="act($event)"
        />
      }
    </ng-template>
  `,
})
export class CommentLayerComponent {
  readonly mode = inject(CommentModeStore);
  readonly threads = inject(ThreadsStore);
  readonly change = inject(ChangeStore);
  readonly version = inject(VersionStore);
  readonly #refs = inject(ReferenceService);
  readonly #toasts = inject(Toasts);
  readonly #dialog = inject(Dialog);
  readonly #overlay = inject(Overlay);
  readonly #document = inject(DOCUMENT);
  readonly #viewContainer = inject(ViewContainerRef);
  readonly #injector = inject(Injector);
  readonly #environment = inject(EnvironmentInjector);
  readonly #appRef = inject(ApplicationRef);
  readonly #shortcuts = inject(ShortcutRegistry);

  /** Opens "Review and send" (the banner, the bar, the header's Approve). */
  readonly review = injectReviewFlow();

  private readonly composerTemplate =
    viewChild.required<TemplateRef<unknown>>('composerTemplate');
  private readonly popoverTemplate =
    viewChild.required<TemplateRef<unknown>>('popoverTemplate');
  private readonly composer = viewChild(ComposerComponent);

  readonly composing = signal<Composing | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly popoverRef = signal<string | null>(null);
  /** Picks of quick decisions (D8), and the decisions whose pick is on its way. */
  readonly decide = injectDecide();
  readonly composerDecision = composerDecision;

  /** Bumped when targets come or go in the page, so pins and docks follow. */
  readonly #domTick = signal(0);

  readonly draftCount = computed(() => this.threads.drafts().length);
  readonly openDecisionCount = computed(
    () => openDecisions(this.version.index(), this.threads.threads()).length,
  );
  readonly numbers = computed(() => threadNumbers(this.threads.threads()));
  readonly groups = computed(() =>
    pinGroupsOf(this.threads.placed(), this.numbers()),
  );
  readonly popover = computed(() => {
    const ref = this.popoverRef();
    const group = ref === null ? undefined : this.groups().get(ref);
    const first = group?.threads[0];
    return group === undefined || first === undefined
      ? null
      : {
          threads: group.threads,
          where: targetLabel(placedTarget(first), this.version.index()),
        };
  });

  /** Pin references whose docked threads are folded away (the pin shows or hides them). */
  readonly #folded = signal<ReadonlySet<string>>(new Set());
  #composerOverlay: ComposerHost | null = null;
  #popoverOverlay: OverlayRef | null = null;
  #shownThread: string | null = null;
  #syncing = false;
  #observer: MutationObserver | null = null;
  /** Pointing at targets: hover, label, clicks, drags, keys, selections. */
  readonly picker = new TargetPicker({
    document: this.#document,
    on: () => this.mode.on(),
    open: (target, element, quote) => this.#open(target, element, quote),
    hint: (text) => this.#toasts.show(text),
    labelOf: (element) => this.#labelOf(element),
  });
  /** The decision controls (D8): every `data-cb-decision` slot, in and outside comment mode. */
  readonly #decisions = new DecisionSlots({
    document: this.#document,
    environment: this.#environment,
    injector: this.#injector,
    appRef: this.#appRef,
    pick: (target, option) => void this.decide.pick(target, option),
    note: (target, at) => this.#openNote(target, at),
  });
  readonly #marks = new PageMarks({
    document: this.#document,
    environment: this.#environment,
    injector: this.#injector,
    appRef: this.#appRef,
    pinClicked: (target) => this.#pinClicked(target),
    act: (action) => void this.act(action),
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    const listen = <K extends keyof DocumentEventMap>(
      type: K,
      handler: (event: DocumentEventMap[K]) => void,
      capture = false,
    ): void => {
      this.#document.addEventListener(type, handler, capture);
      destroyRef.onDestroy(() =>
        this.#document.removeEventListener(type, handler, capture),
      );
    };
    const picker = this.picker;
    listen('pointerover', (e) => picker.over(e));
    listen('focusin', (e) => picker.focus(e));
    listen('pointerdown', (e) => picker.down(e), true);
    listen('pointermove', (e) => picker.move(e));
    listen('pointerup', (e) => picker.up(e));
    listen('pointercancel', () => picker.cancel());
    listen('mouseup', (e) => picker.selected(e));
    listen('click', (e) => picker.click(e), true);
    listen('keydown', (e) => picker.key(e));
    listen('scroll', () => this.#scrolled(), true);
    const view = this.#document.defaultView;
    if (view !== null) {
      const resized = (): void => this.#domTick.update((n) => n + 1);
      view.addEventListener('resize', resized);
      destroyRef.onDestroy(() => view.removeEventListener('resize', resized));
      const visible = view.visualViewport;
      const keep = (): void => keepInView(this.composing());
      visible?.addEventListener('resize', keep);
      destroyRef.onDestroy(() => visible?.removeEventListener('resize', keep));
    }

    // Targets come and go as tabs, the pane and diffs render: pins, docks and tabindex follow.
    if (typeof MutationObserver !== 'undefined') {
      let queued = false;
      const observer = new MutationObserver(() => {
        if (this.#syncing || queued) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          this.#domTick.update((n) => n + 1);
        });
      });
      observer.observe(this.#document.body, { childList: true, subtree: true });
      this.#observer = observer;
      destroyRef.onDestroy(() => observer.disconnect());
    }

    effect(() => {
      const on = this.mode.on();
      untracked(() => (on ? this.#enter() : this.#leave()));
    });
    effect(() => {
      const groups = this.groups();
      const folded = this.#folded();
      const on = this.mode.on();
      this.threads.threads();
      this.decide.busy();
      this.#domTick();
      untracked(() => this.#sync(groups, folded, on));
    });
    effect(() => {
      const thread = this.#refs.thread();
      this.#domTick();
      this.groups();
      untracked(() => this.#showAsked(thread));
    });

    this.#shortcuts.register([
      {
        key: 'Escape',
        label: 'Close the composer',
        group: 'Comments',
        priority: 40,
        run: () => {
          if (this.composing() === null) return false;
          void this.cancelComposer({
            dirty: this.composer()?.dirty() === true,
          });
          return true;
        },
      },
      {
        key: 'Escape',
        label: 'Close the thread',
        group: 'Comments',
        priority: 30,
        run: () => {
          if (this.popoverRef() === null) return false;
          this.#closePopover();
          return true;
        },
      },
      {
        key: 'n',
        label: 'Next open thread',
        group: 'Comments',
        run: () => this.#step(1),
      },
      {
        key: 'p',
        label: 'Previous open thread',
        group: 'Comments',
        run: () => this.#step(-1),
      },
    ]);

    destroyRef.onDestroy(() => {
      this.#leave();
      this.#closeComposer();
      this.#closePopover();
      this.#marks.clear();
      this.#decisions.clear();
    });
  }

  // ---- Comment mode on and off ----

  #enter(): void {
    this.#domTick.update((n) => n + 1);
  }

  #leave(): void {
    this.picker.reset();
    this.#marks.untab();
    if (this.composing() !== null) this.#closeComposer();
  }

  /** The label of a target, or of a range picked on it: its `data-cb-label`, or one made from the reference. */
  #labelOf(element: Element, ref = refOf(element)): string {
    return (
      (ref === refOf(element) ? element.getAttribute(LABEL_ATTR) : null) ??
      targetLabel(ref, this.version.index())
    );
  }

  // ---- Scrolling ----

  #scrolled(): void {
    if (this.picker.hovered !== null) this.picker.placeLabel();
    this.#composerOverlay?.updatePosition();
    this.#popoverOverlay?.updatePosition();
    if (this.picker.floating() !== null) this.picker.floating.set(null);
  }

  // ---- The composer ----

  #open(
    target: string,
    element: Element,
    quote?: TextQuote,
    draft?: Thread,
  ): void {
    if (this.composing() !== null && this.composer()?.dirty() === true) {
      this.composer()?.focus();
      return;
    }
    this.#closePopover();
    this.#closeComposer();
    this.picker.hover(null);
    this.picker.pick(element, target, quote !== undefined);
    this.saveError.set(null);
    const dock = composerDockOf(element);
    this.composing.set({
      target,
      element,
      label: this.#labelOf(element, target),
      ...(quote === undefined ? {} : { quote }),
      docked: dock !== null,
      ...(draft === undefined ? {} : { draft }),
    });
    const portal = new TemplatePortal(
      this.composerTemplate(),
      this.#viewContainer,
    );
    if (dock !== null) {
      // In the context pane the composer docks at the pane's foot (add-web D9), the picked line stays marked.
      const outlet = new DomPortalOutlet(dock);
      outlet.attach(portal);
      this.#composerOverlay = {
        dispose: () => outlet.dispose(),
        updatePosition: () => undefined,
      };
      return;
    }
    const overlay = this.#overlay.create({
      positionStrategy: this.#position(element, 10),
      scrollStrategy: this.#overlay.scrollStrategies.reposition(),
      ...(this.#phone() ? { width: 'calc(100vw - 24px)' } : {}),
    });
    overlay.attach(portal);
    this.#composerOverlay = overlay;
  }

  #phone(): boolean {
    return isPhone(this.#document);
  }

  #position(element: Element, gap: number): PositionStrategy {
    return besideTarget(this.#overlay, element, gap, this.#phone());
  }

  async save(body: string, draft: boolean): Promise<void> {
    const c = this.composing();
    if (c === null || this.saving()) return;
    this.saving.set(true);
    const answer =
      c.draft === undefined
        ? await this.threads.create({
            target: c.target,
            body,
            draft,
            ...(c.quote === undefined ? {} : { quote: c.quote }),
          })
        : await this.threads.edit(c.draft.id, body);
    this.saving.set(false);
    if (!answer.ok) {
      this.saveError.set(answer.error.message);
      return;
    }
    if (!draft) this.#toasts.show('Sent.');
    this.#closeComposer();
    this.#document.getSelection()?.removeAllRanges();
  }

  async cancelComposer(cancel: ComposerCancel): Promise<void> {
    if (cancel.dirty) {
      const ref = openDialog<boolean, ConfirmData, ConfirmDialogComponent>(
        this.#dialog,
        ConfirmDialogComponent,
        {
          title: 'Discard this comment?',
          text: 'What you typed is not saved anywhere yet.',
          confirm: 'Discard',
          danger: true,
        },
      );
      if ((await firstValueFrom(ref.closed)) !== true) {
        this.composer()?.focus();
        return;
      }
    }
    const element = this.composing()?.element;
    this.#closeComposer();
    if (element instanceof HTMLElement && this.mode.on())
      element.focus({ preventScroll: true });
  }

  #closeComposer(): void {
    this.#composerOverlay?.dispose();
    this.#composerOverlay = null;
    this.composing.set(null);
    this.picker.clearPicked();
  }

  // ---- Quick decisions (D8) ----

  /** "Add a note" on the draft pick of `target`: the composer on that draft's body, at the control. */
  #openNote(target: string, at: Element): void {
    const draft = decisionOn(this.threads.threads(), target);
    if (draft === undefined || !draft.draft) return;
    this.#open(target, at, undefined, draft);
  }

  // ---- Pins, docks and highlights ----

  #sync(
    groups: ReadonlyMap<string, PinGroup>,
    folded: ReadonlySet<string>,
    commenting: boolean,
  ): void {
    // A composer whose target left the page (another tab) goes with it, unless text was typed.
    const composing = this.composing();
    if (
      composing !== null &&
      !composing.element.isConnected &&
      this.composer()?.empty() !== false
    )
      this.#closeComposer();
    this.#syncing = true;
    try {
      this.#marks.sync({
        groups,
        folded,
        commenting,
        popover: this.popoverRef(),
        placed: this.threads.placed(),
        bundleId: this.change.id() ?? '',
      });
      this.#decisions.sync({
        threads: this.threads.threads(),
        busy: this.decide.busy(),
      });
    } finally {
      // What the sync itself changed is not a change of the page.
      this.#observer?.takeRecords();
      this.#syncing = false;
    }
  }

  #pinClicked(target: Element): void {
    const ref = refOf(target);
    if (this.#marks.dockOf(ref) !== null) {
      this.#folded.update((folded) => {
        const next = new Set(folded);
        if (!next.delete(ref)) next.add(ref);
        return next;
      });
      return;
    }
    if (this.popoverRef() === ref) {
      this.#closePopover();
      return;
    }
    this.#openPopover(
      ref,
      this.#marks.pins().find(([t]) => t === target)?.[1] ?? target,
    );
  }

  #openPopover(ref: string, anchor: Element): void {
    this.#closePopover();
    if (this.composing() !== null) this.#closeComposer();
    this.popoverRef.set(ref);
    const overlay = this.#overlay.create({
      positionStrategy: this.#position(anchor, 8),
      scrollStrategy: this.#overlay.scrollStrategies.reposition(),
    });
    overlay.attach(
      new TemplatePortal(this.popoverTemplate(), this.#viewContainer),
    );
    overlay.outsidePointerEvents().subscribe((event) => {
      if (event.target instanceof Element && event.target === anchor) return;
      if (event.target instanceof Element && inOverlay(event.target)) return;
      this.#closePopover();
    });
    this.#popoverOverlay = overlay;
    this.#domTick.update((n) => n + 1);
  }

  #closePopover(): void {
    this.#popoverOverlay?.dispose();
    this.#popoverOverlay = null;
    if (this.popoverRef() !== null) {
      this.popoverRef.set(null);
      this.#domTick.update((n) => n + 1);
    }
  }

  /** Runs an action from a thread card. */
  readonly act = injectThreadActions();

  // ---- n / p and ?thread= ----

  /** Goes to the next (`by` 1) or previous (-1) pin with an open thread on the page. */
  #step(by: 1 | -1): boolean {
    const pins = [...this.#marks.pins()]
      .filter(([target]) =>
        (this.groups().get(refOf(target))?.threads ?? []).some(
          (t) => t.state === 'open',
        ),
      )
      .sort(([a], [b]) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      );
    if (pins.length === 0) {
      this.#toasts.show('No open threads here.');
      return true;
    }
    const current = pins.findIndex(
      ([target]) => refOf(target) === this.popoverRef(),
    );
    const at =
      current === -1
        ? by === 1
          ? 0
          : pins.length - 1
        : (current + by + pins.length) % pins.length;
    const entry = pins[at];
    if (entry !== undefined) this.#reveal(entry[0], entry[1]);
    return true;
  }

  /**
   * Brings a pin's target to the middle of the view and opens its threads. The scroll is instant and placed again a
   * frame later (lean-version-index D8): bodies above it render on the way and change their height, so a smooth
   * scroll to a place computed before it would stop off target.
   */
  #reveal(target: Element, pin: HTMLButtonElement): void {
    const center = (): void => target.scrollIntoView({ block: 'center' });
    center();
    requestAnimationFrame(center);
    pin.focus({ preventScroll: true });
    const ref = refOf(target);
    if (ownPinOf(target) === pin) {
      if (pin.getAttribute('aria-expanded') === 'false') pin.click();
    } else if (this.#marks.dockOf(ref) !== null)
      this.#folded.update((folded) => {
        const next = new Set(folded);
        next.delete(ref);
        return next;
      });
    else this.#openPopover(ref, pin);
  }

  /** `?thread=<id>`: scrolls to its pin and opens it, once per id, as soon as its place is on the page. */
  #showAsked(id: string | null): void {
    if (id === null) {
      this.#shownThread = null;
      return;
    }
    if (id === this.#shownThread) return;
    const thread = this.threads.threads().find((t) => t.id === id);
    if (thread === undefined || thread.placement.result === 'outdated') return;
    if (thread.state === 'resolved' && !this.threads.showResolved()) {
      this.threads.setShowResolved(true);
      return;
    }
    const ref = pinTargetOf(placedTarget(thread));
    const entry = this.#marks.pins().find(([target]) => refOf(target) === ref);
    if (entry === undefined) return;
    this.#shownThread = id;
    setTimeout(() => this.#reveal(entry[0], entry[1]));
  }
}
