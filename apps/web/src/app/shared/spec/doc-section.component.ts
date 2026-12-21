import { Component, computed, input, output } from '@angular/core';
import { listItems } from '@changebook/format';

import type { BacklinkRow } from '../../data/references';
import { ButtonDirective } from '../button.directive';
import { IconComponent } from '../icon.component';
import type { PaneContentOutputs } from '../pane/pane-content';
import type { SectionView, TaskView } from './openspec-view';
import type { MarkdownOptions } from '../render-markdown';
import { SpecBacklinksComponent } from './spec-backlinks.component';
import { SpecMarkdownDirective } from './spec-markdown.directive';

/** A run of a section's body: Markdown, or consecutive tasks shown as one checklist. */
type Block =
  | {
      readonly kind: 'markdown';
      readonly text: string;
      /** Rendering with the section as target, its items and table rows numbered on after earlier runs (D6). */
      readonly options: MarkdownOptions;
    }
  | {
      readonly kind: 'tasks';
      readonly tasks: readonly (TaskView & {
        readonly options: MarkdownOptions;
      })[];
    };

const HEADING_CLASSES: Readonly<Record<number, string>> = {
  1: 'text-headline text-ink',
  2: 'text-title text-ink',
  3: 'text-title text-ink',
};

const noBacklinks = (): readonly BacklinkRow[] => [];

/**
 * A section of `proposal.md`, `design.md` or `tasks.md` (D7): its heading with its slug anchor (a design decision
 * `D3 …` answers to `#d3` and shows its number in mono) and "Copy reference" on hover, its text, and in `tasks.md`
 * a read-only checklist with the task numbers. Sections and tasks are comment targets (`data-cb-target`, D9); a
 * `lit` task takes the highlighter.
 */
@Component({
  selector: 'app-doc-section',
  imports: [
    ButtonDirective,
    IconComponent,
    SpecBacklinksComponent,
    SpecMarkdownDirective,
  ],
  host: { '[class]': 'sectionClass()' },
  template: `
    @let s = section();
    <section
      class="scroll-mt-bar-20"
      [attr.data-cb-target]="s.ref"
      [attr.aria-label]="s.heading === '' ? null : s.heading"
    >
      @if (s.heading !== '') {
        <div class="group/head mb-2 flex items-start gap-2">
          <div
            class="m-0 min-w-0 flex-1"
            role="heading"
            [class]="headingClass()"
            [id]="s.anchor"
            [attr.aria-level]="s.depth + 1"
          >
            @if (number(); as n) {
              <span class="mr-1.5 font-mono text-graphite">{{ n.number }}</span
              >{{ n.rest }}
            } @else {
              {{ s.heading }}
            }
          </div>
          @if (copyable()) {
            <button
              type="button"
              appButton
              size="icon-sm"
              variant="ghost"
              class="-mt-0.5 opacity-0 group-hover/head:opacity-100 focus-visible:opacity-100 max-phone:opacity-100"
              title="Copy reference"
              [attr.aria-label]="'Copy reference ' + s.ref"
              (click)="copyReference.emit(s.ref)"
            >
              <app-icon name="copy" class="size-3.5" />
            </button>
          }
        </div>
      }
      @for (block of blocks(); track $index) {
        @if (block.kind === 'markdown') {
          <div
            class="mb-3 last:mb-0"
            [appSpecMarkdown]="block.text"
            [options]="block.options"
            [openRef]="openRef()"
            (openReference)="openReference.emit($event)"
          ></div>
        } @else {
          <ul class="m-0 mb-3 flex list-none flex-col p-0 last:mb-0">
            @for (task of block.tasks; track task.ref) {
              <li
                class="-mx-2 flex scroll-mt-bar-20 items-start gap-2.5 rounded-control px-2 py-1.5 transition-[background-color] duration-(--app-move) ease-app"
                [class.bg-mark-line]="lit() === task.ref"
                [attr.data-cb-target]="task.ref"
              >
                <span
                  class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-key border"
                  [class]="
                    task.done
                      ? 'border-ink bg-ink text-paper'
                      : 'border-edge bg-paper'
                  "
                  role="img"
                  [attr.aria-label]="task.done ? 'Done' : 'Open'"
                >
                  @if (task.done) {
                    <app-icon name="check" class="size-3" [strokeWidth]="2.5" />
                  }
                </span>
                <span
                  class="mt-px w-9 shrink-0 font-mono text-address font-semibold text-graphite"
                  >{{ task.number }}</span
                >
                <span
                  class="min-w-0 flex-1"
                  [class]="task.done ? 'text-graphite' : 'text-charcoal'"
                >
                  <span
                    [appSpecMarkdown]="task.text"
                    [options]="inline()"
                    [openRef]="openRef()"
                    (openReference)="openReference.emit($event)"
                  ></span>
                  @if (task.nested !== '') {
                    <div
                      class="mt-1.5"
                      [appSpecMarkdown]="task.nested"
                      [options]="task.options"
                      [openRef]="openRef()"
                      (openReference)="openReference.emit($event)"
                    ></div>
                  }
                </span>
                @let links = copyable() ? backlinks()(task.ref) : [];
                @if (links.length > 0) {
                  <span class="shrink-0 max-phone:hidden">
                    <app-spec-backlinks
                      [rows]="links"
                      (reveal)="reveal.emit($event)"
                    />
                  </span>
                }
              </li>
            }
          </ul>
        }
      }
      @let sectionLinks = copyable() ? backlinks()(s.ref) : [];
      @if (sectionLinks.length > 0 && s.heading !== '') {
        <div class="mt-3">
          <app-spec-backlinks
            [rows]="sectionLinks"
            (reveal)="reveal.emit($event)"
          />
        </div>
      }
    </section>
  `,
})
export class DocSectionComponent {
  readonly section = input.required<SectionView>();
  readonly options = input.required<MarkdownOptions>();
  /** The task (its reference) the open reference points at. */
  readonly lit = input<string | null>(null);
  readonly openRef = input<string | null>(null);
  /** In the Spec tab: "Copy reference" on the heading and the back-links. */
  readonly copyable = input(false);
  readonly backlinks =
    input<(ref: string) => readonly BacklinkRow[]>(noBacklinks);

  readonly openReference = output<PaneContentOutputs['openReference']>();
  readonly copyReference = output<string>();
  readonly reveal = output<string>();

  readonly inline = computed<MarkdownOptions>(() => ({
    ...this.options(),
    inline: true,
  }));

  /** A design decision's number apart from its words (`D3`, `Our own tar`). */
  readonly number = computed(() => {
    const s = this.section();
    if (!/^d\d+$/.test(s.anchor)) return null;
    const match = /^(D\d+)\s*(.*)$/.exec(s.heading);
    return match === null ? null : { number: match[1], rest: match[2] };
  });

  readonly headingClass = computed(
    () =>
      HEADING_CLASSES[this.section().depth] ?? 'text-ui font-semibold text-ink',
  );

  /** Parts open with room above; a second-level heading starts a ruled part. */
  readonly sectionClass = computed(() => {
    const depth = this.section().depth;
    if (depth === 2)
      return 'block mt-8 border-t border-seam pt-6 first:mt-0 first:border-t-0 first:pt-0';
    if (depth <= 1) return 'block';
    return 'block mt-6 first:mt-0';
  });

  /**
   * The runs of the body. Markdown runs render with the section as their target; their top-level items and
   * their table rows count on through the section (a `tasks.md` section is cut into runs around its tasks, D6). What is nested under a
   * task renders with the task as its target.
   */
  readonly blocks = computed<readonly Block[]>(() => {
    const blocks: Block[] = [];
    const section = this.section();
    const options = this.options();
    let itemOffset = 0;
    for (const part of section.parts) {
      const last = blocks.at(-1);
      if (part.kind === 'markdown') {
        blocks.push({
          kind: 'markdown',
          text: part.text,
          options: {
            ...options,
            target: section.ref,
            itemOffset,
            ...part.rows,
          },
        });
        itemOffset += listItems(part.text).items.length;
        continue;
      }
      const task = {
        ...part.task,
        options: { ...options, target: part.task.ref, ...part.task.rows },
      };
      if (last?.kind === 'tasks')
        blocks[blocks.length - 1] = {
          kind: 'tasks',
          tasks: [...last.tasks, task],
        };
      else blocks.push({ kind: 'tasks', tasks: [task] });
    }
    return blocks;
  });
}
