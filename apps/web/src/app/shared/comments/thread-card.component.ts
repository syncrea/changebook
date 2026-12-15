import {
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import type { Reply, Thread } from '@changebook/format/contract';

import { AvatarComponent } from '../avatar.component';
import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import { renderMarkdown, trustHtml } from '../render-markdown';
import { relativeTime } from '../time';
import {
  RefLinksDirective,
  type RefRequest,
} from '../walk/ref-links.directive';
import {
  placementNote,
  stateBadge,
  whoOf,
  type StateBadge,
} from './thread-words';

const BADGE_TONES: Readonly<Record<StateBadge['tone'], string>> = {
  draft: 'border border-dashed border-pencil text-pencil-text',
  open: 'bg-pencil-tint text-pencil-text',
  done: 'bg-wash text-mist',
};

/** What the owner does with a thread. */
export type ThreadAction =
  | { readonly kind: 'reply'; readonly body: string }
  | { readonly kind: 'resolve'; readonly body?: string }
  | { readonly kind: 'reopen' }
  | { readonly kind: 'edit'; readonly body: string }
  | { readonly kind: 'ref'; readonly request: RefRequest }
  | { readonly kind: 'delete' }
  /** Go to the thread's place in the version shown (the Feedback list). */
  | { readonly kind: 'show' }
  /** Open the version the thread was made on, at its place (an outdated thread). */
  | { readonly kind: 'show-made' };

/**
 * One thread (add-web D9) as a popover, docked under its diff line, or in the Feedback list: the author as person
 * or agent, the time, the state, where it sits in this version (moved, changed with the earlier text, outdated),
 * the quote, the body, the replies with resolutions and reopenings in order, and the actions: reply, resolve or
 * reopen, and for own drafts edit and delete. Pure: every action goes out as {@link ThreadAction}.
 */
@Component({
  selector: 'app-thread-card',
  imports: [
    AvatarComponent,
    ButtonDirective,
    FormField,
    FormRoot,
    IconComponent,
    RefLinksDirective,
    RouterLink,
  ],
  host: {
    class:
      'block rounded-card border border-hairline bg-paper text-button text-charcoal',
    '[class.shadow-pop]': 'look() === "popover"',
    '[class.shadow-chip]': 'look() === "docked"',
    'data-cb-ui': '',
    '[attr.id]': '"thread-" + thread().id',
  },
  template: `
    @let t = thread();
    <div class="flex items-center gap-2 px-3 pt-2.5">
      <app-avatar [name]="t.author.name" [kind]="t.author.kind" [size]="22" />
      <span class="font-semibold text-ink">{{ who() }}</span>
      <span class="min-w-0 truncate text-label text-mist"
        >{{ where() ? where() + ' · ' : '' }}{{ when() }}</span
      >
      <span
        class="ml-auto shrink-0 rounded-pill px-1.75 py-px text-tag font-semibold whitespace-nowrap"
        [class]="badgeClass()"
        >{{ badge().text }}</span
      >
    </div>
    <div class="pt-1.5 pr-3 pb-2.5 pl-10.5 max-phone:pl-3">
      @if (t.choice; as choice) {
        <p class="m-0 mb-1.5 flex flex-wrap items-baseline gap-x-1.5 text-ui">
          <span class="text-label text-mist">Picked:</span>
          <span class="font-semibold text-pencil-text">{{ choice.label }}</span>
        </p>
      }
      @if (placement(); as note) {
        <p
          class="m-0 mb-1.5 flex flex-wrap items-baseline gap-x-2 text-label text-mist"
        >
          <span>{{ note.text }}</span>
          @if (note.showMade) {
            <button
              type="button"
              class="border-0 bg-transparent p-0 text-label font-medium text-ink underline decoration-edge underline-offset-3"
              (click)="act.emit({ kind: 'show-made' })"
            >
              Show in v{{ t.anchor.version }}
            </button>
          }
        </p>
        @if (note.was) {
          <details class="mb-2 text-label text-mist">
            <summary class="cursor-pointer">was:</summary>
            <pre
              class="m-0 mt-1 max-h-40 overflow-auto rounded-small bg-wash px-2.5 py-1.5 text-code whitespace-pre-wrap text-graphite"
              >{{ t.anchor.snapshot }}</pre
            >
          </details>
        }
      }
      @if (t.anchor.quote; as q) {
        <p
          class="m-0 mb-1.5 border-l-2 border-crease py-0.5 pl-2.5 font-mono text-label text-mist"
        >
          {{ q.exact }}
        </p>
      }
      @if (editing()) {
        <form [formRoot]="editForm" class="flex flex-col gap-2">
          <textarea
            class="block min-h-19 w-full resize-y py-2 text-ui rounded-control border border-edge bg-paper px-2.5 text-ink hover:border-crease focus-visible:border-ink focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-ink"
            aria-label="Edit the draft"
            [formField]="editForm.body"
            (keydown)="editKey($event)"
          ></textarea>
          <div class="flex justify-end gap-1.5">
            <button
              type="button"
              appButton
              size="sm"
              (click)="editing.set(false)"
            >
              Cancel
            </button>
            <button
              type="submit"
              appButton
              size="sm"
              variant="pencil"
              [disabled]="editText().body.trim() === ''"
            >
              Save
            </button>
          </div>
        </form>
      } @else {
        <div
          class="text-ui"
          appRefLinks
          (openRef)="act.emit({ kind: 'ref', request: $event })"
          [innerHTML]="markdown(t.body)"
        ></div>
      }
      @for (r of replies(); track r.reply.id) {
        @if (r.reply.kind === 'reply') {
          <div class="mt-2.5 flex gap-2">
            <app-avatar
              class="mt-0.5"
              [name]="r.reply.author.name"
              [kind]="r.reply.author.kind"
              [size]="18"
            />
            <div class="min-w-0">
              <span class="font-semibold text-ink">{{ r.who }}</span>
              <span class="text-label text-mist">
                {{ r.version ? 'in v' + r.version + ' · ' : ''
                }}{{ r.when }}</span
              >
              <div
                class="text-ui"
                appRefLinks
                (openRef)="act.emit({ kind: 'ref', request: $event })"
                [innerHTML]="markdown(r.reply.body)"
              ></div>
            </div>
          </div>
        } @else {
          <p
            class="m-0 mt-2.5 flex items-baseline gap-1.5 text-label text-mist"
          >
            <app-icon
              [name]="r.reply.kind === 'resolved' ? 'check' : 'reply'"
              class="relative top-0.5 size-3.5"
            />
            <span
              ><span class="font-strong text-graphite">{{ r.who }}</span>
              {{ r.reply.kind === 'resolved' ? 'resolved' : 'reopened' }}
              this{{ r.version ? ' in v' + r.version : ''
              }}{{ r.reply.body ? ':' : '' }}
              @if (r.reply.body) {
                <span class="text-charcoal">{{ r.reply.body }}</span>
              }
            </span>
          </p>
        }
      }
      @if (answered(); as link) {
        <p class="m-0 mt-2 text-label">
          <span class="font-strong text-approved-text"
            >answered in v{{ t.resolvedIn }}</span
          >
          ·
          <a
            class="font-medium text-ink underline decoration-edge underline-offset-3"
            [routerLink]="link"
            >What changed</a
          >
        </p>
      }
    </div>
    @if (look() !== 'compact') {
      <div class="flex items-center gap-1.5 border-t border-seam px-3 py-2">
        @if (t.draft) {
          <span class="mr-auto text-label text-mist">In your feedback</span>
          @if (!editing()) {
            <button type="button" appButton size="sm" (click)="startEdit()">
              Edit
            </button>
          }
          <button
            type="button"
            appButton
            size="sm"
            variant="ghost"
            class="text-del-text"
            (click)="act.emit({ kind: 'delete' })"
          >
            <app-icon name="delete" class="size-3.5" />Delete
          </button>
        } @else {
          <form [formRoot]="replyForm" class="flex min-w-0 flex-1 gap-1.5">
            <input
              class="h-7 min-w-0 flex-1 text-note rounded-control border border-edge bg-paper px-2.5 text-ink hover:border-crease focus-visible:border-ink focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-ink"
              placeholder="Reply…"
              aria-label="Reply"
              [formField]="replyForm.body"
            />
            @if (replyText().body.trim() !== '') {
              <button type="submit" appButton size="sm" variant="pencil">
                <app-icon name="reply" class="size-3.5" />Reply
              </button>
            }
          </form>
          @if (t.state === 'open') {
            <button type="button" appButton size="sm" (click)="resolve()">
              <app-icon name="check" class="size-3.5" />Resolve
            </button>
          } @else {
            <button
              type="button"
              appButton
              size="sm"
              (click)="act.emit({ kind: 'reopen' })"
            >
              Reopen
            </button>
          }
        }
        @if (look() === 'list' && placement()?.showMade !== true) {
          <button
            type="button"
            appButton
            size="sm"
            variant="ghost"
            (click)="act.emit({ kind: 'show' })"
          >
            <app-icon name="open-tab" class="size-3.5" />Show
          </button>
        }
      </div>
    }
  `,
})
export class ThreadCardComponent {
  readonly #sanitizer = inject(DomSanitizer);
  readonly #rendered = new Map<string, SafeHtml>();
  readonly thread = input.required<Thread>();
  /** The bundle, for the "What changed" link of an answered thread. */
  readonly bundleId = input.required<string>();
  /** Where it sits, in words ("Line 28 · middleware.ts"); empty to leave out. */
  readonly where = input('');
  /** `popover`: floating (pop shadow); `docked`: in the diff (1 px shadow); `list`: the Feedback tab; `compact`: no actions. */
  readonly look = input<'popover' | 'docked' | 'list' | 'compact'>('popover');
  /** For the relative times; the reader's now by default. */
  readonly now = input<number | undefined>(undefined);

  readonly act = output<ThreadAction>();

  readonly editing = signal(false);
  readonly editText = signal({ body: '' });
  readonly editForm = form(this.editText, () => undefined, {
    submission: {
      action: async () => {
        const body = this.editText().body.trim();
        if (body === '') return undefined;
        this.act.emit({ kind: 'edit', body });
        this.editing.set(false);
        return undefined;
      },
    },
  });

  readonly replyText = signal({ body: '' });
  readonly replyForm = form(this.replyText, () => undefined, {
    submission: {
      action: async () => {
        const body = this.replyText().body.trim();
        if (body === '') return undefined;
        this.act.emit({ kind: 'reply', body });
        this.replyText.set({ body: '' });
        return undefined;
      },
    },
  });

  readonly who = computed(() => whoOf(this.thread().author));
  readonly when = computed(() =>
    relativeTime(this.thread().createdAt, this.now()),
  );
  readonly badge = computed(() => stateBadge(this.thread()));
  readonly badgeClass = computed(() => BADGE_TONES[this.badge().tone]);
  /** Where it sits; a decision placed `changed` asks other options now (D9), its old pick stays shown. */
  readonly placement = computed(() => {
    const t = this.thread();
    const note = placementNote(t);
    return note !== null &&
      t.choice !== undefined &&
      t.placement.result === 'changed'
      ? { ...note, text: `The options changed since v${t.anchor.version}` }
      : note;
  });
  readonly replies = computed(() =>
    this.thread().replies.map((reply: Reply) => ({
      reply,
      who: whoOf(reply.author),
      when: relativeTime(reply.createdAt, this.now()),
      version: reply.version,
    })),
  );
  readonly answered = computed(() => {
    const t = this.thread();
    return t.state === 'resolved' && t.resolvedIn !== undefined
      ? [
          '/c',
          this.bundleId(),
          'compare',
          Math.max(1, t.resolvedIn - 1),
          t.resolvedIn,
        ]
      : null;
  });

  startEdit(): void {
    this.editText.set({ body: this.thread().body });
    this.editing.set(true);
  }

  editKey(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.editing.set(false);
    }
  }

  /** Resolves, taking a typed reply along as the closing words. */
  resolve(): void {
    const body = this.replyText().body.trim();
    this.act.emit(
      body === '' ? { kind: 'resolve' } : { kind: 'resolve', body },
    );
    this.replyText.set({ body: '' });
  }

  /** A comment's Markdown through the one sanitizing renderer (D8): references become chips, links http(s)/mailto. */
  markdown(body: string): SafeHtml {
    const known = this.#rendered.get(body);
    if (known !== undefined) return known;
    const html = trustHtml(this.#sanitizer, renderMarkdown(body));
    this.#rendered.set(body, html);
    return html;
  }
}
