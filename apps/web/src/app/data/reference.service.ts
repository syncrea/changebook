import { computed, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { homeTabOf, parsedOf, tabOf, type ChangeTab } from './references';

/** The navigation state that marks a history entry pushed by opening the pane (so closing goes Back). */
const PANE_STATE = 'cbPane';

/** Opening with Ctrl or Cmd held goes to the target's own tab instead of the pane (D4). */
const wantsTab = (event?: MouseEvent | KeyboardEvent): boolean =>
  event !== undefined && (event.ctrlKey || event.metaKey);

/**
 * Opening references (add-web D2, D3): the one way every part of the change view opens a target. The state is in
 * the URL of the change page, so every view is a link:
 *
 * - `?ref=<reference>`: the context pane shows that target. Opening pushes a history entry, so Back closes it.
 * - `?tab=walkthrough|changes|spec|feedback`: the tab.
 * - `?at=<reference>`: the place a tab scrolls to and makes stand out briefly ("Open in its tab", a back-link).
 * - `?thread=<id>`: the thread in view.
 * - `?step=<slug>`: the walkthrough step whose files the Changes tab shows (`none`: the files no step refers to).
 *
 * Callers: reference chips and diagram nodes (walkthrough), line numbers and back-link bars (diff), requirement
 * back-links (spec), threads (comments). Every caller passes the click event so Ctrl/Cmd-click opens the tab.
 */
@Injectable({ providedIn: 'root' })
export class ReferenceService {
  readonly #router = inject(Router);
  readonly #location = inject(Location);

  readonly #params = toSignal(
    this.#router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.#router.parseUrl(this.#router.url).queryParamMap),
    ),
    { initialValue: this.#router.parseUrl(this.#router.url).queryParamMap },
  );

  /** The reference open in the context pane, or null. */
  readonly ref = computed(() => this.#params().get('ref'));
  /** The tab shown. */
  readonly tab = computed<ChangeTab>(() => tabOf(this.#params().get('tab')));
  /** The place the tab shows and makes stand out, or null. */
  readonly at = computed(() => this.#params().get('at'));
  /** The thread in view, or null. */
  readonly thread = computed(() => this.#params().get('thread'));
  /** The step whose files the Changes tab shows, or null for all files. */
  readonly step = computed(() => this.#params().get('step'));

  /** Opens `ref` in the context pane, or with Ctrl/Cmd held in its own tab. */
  open(ref: string, event?: MouseEvent | KeyboardEvent): void {
    if (wantsTab(event)) {
      this.openInTab(ref);
      return;
    }
    if (ref === this.ref()) return;
    void this.#router.navigate([], {
      queryParams: { ref },
      queryParamsHandling: 'merge',
      state: { [PANE_STATE]: true },
    });
  }

  /** Closes the context pane: Back when opening it made the history entry, otherwise in place. */
  close(): void {
    if (this.ref() === null) return;
    const state: unknown = this.#location.getState();
    if (
      typeof state === 'object' &&
      state !== null &&
      (state as Record<string, unknown>)[PANE_STATE] === true
    ) {
      this.#location.back();
      return;
    }
    void this.#router.navigate([], {
      queryParams: { ref: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Shows `ref` in its own tab (diffs in Changes, OpenSpec in Spec, steps in Walkthrough) and closes the pane. */
  openInTab(ref: string): void {
    const parsed = parsedOf(ref);
    if (parsed === undefined) return;
    void this.#router.navigate([], {
      queryParams: { tab: homeTabOf(parsed.kind), at: ref, ref: null },
      queryParamsHandling: 'merge',
    });
  }

  /** Goes back to a place that refers to the open target (a back-link): its tab, scrolled there. */
  reveal(place: string): void {
    this.openInTab(place);
  }

  /** Shows another tab. */
  showTab(tab: ChangeTab): void {
    void this.#router.navigate([], {
      queryParams: { tab: tab === 'walkthrough' ? null : tab, at: null },
      queryParamsHandling: 'merge',
    });
  }

  /** Copies a reference as text ("Copy reference"); false when the browser refused. */
  async copy(ref: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(ref);
      return true;
    } catch {
      return false;
    }
  }
}
