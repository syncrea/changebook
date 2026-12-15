import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { DiffViewComponent } from '../../shared/diff/diff-view.component';
import { IconComponent } from '../../shared/icon.component';
import {
  interVersionFile,
  STATUS_CLASSES,
  STATUS_WORDS,
  type FileRow,
} from './compare-view';

/**
 * Files (D10 §2): every touched file whose after-contents differ between the two versions, with its line counts
 * and a link to its diff in the change view; the unchanged files as a count that opens. Under each changed text
 * file, the shared diff view (`shared/diff/`) shows what changed between the two versions' after-contents
 * (`interVersionFile` of the row's hunks).
 */
@Component({
  selector: 'app-compare-files',
  imports: [DiffViewComponent, IconComponent, RouterLink],
  host: { class: 'block' },
  template: `
    @if (files().length > 0) {
      <ul class="m-0 flex list-none flex-col p-0">
        @for (file of rows(); track file.path) {
          <li class="border-b border-seam py-2.5 first:pt-0 last:border-b-0">
            <div
              class="grid grid-cols-[5.5rem_minmax(0,1fr)_auto_auto] items-center gap-x-3 max-phone:grid-cols-[minmax(0,1fr)_auto] max-phone:gap-y-0.5"
            >
              <span
                class="text-label max-phone:col-span-2"
                [class]="file.statusClass"
                >{{ file.statusWord }}</span
              >
              <a
                class="truncate font-mono text-address text-ink no-underline hover:underline"
                [title]="file.path"
                [routerLink]="file.link.commands"
                [queryParams]="file.link.queryParams"
                >{{ file.path }}</a
              >
              <span class="font-mono text-code whitespace-nowrap tabular-nums">
                @if (file.binary) {
                  <span class="text-mist">binary</span>
                } @else if (file.counted) {
                  <span class="text-add-text">+{{ file.additions }}</span>
                  <span class="ml-1.5 text-del-text"
                    >−{{ file.deletions }}</span
                  >
                }
              </span>
              <a
                tabindex="-1"
                class="inline-flex items-center gap-1 justify-self-end rounded-small px-1.5 py-0.5 text-label text-graphite no-underline hover:bg-wash hover:text-ink max-phone:hidden"
                [routerLink]="file.link.commands"
                [queryParams]="file.link.queryParams"
                [attr.aria-label]="'Open ' + file.path + ' in ' + file.in"
                >Open in {{ file.in }}<app-icon name="next" class="size-3.5"
              /></a>
            </div>
            @if (file.diff; as diff) {
              <div
                data-slot="inter-version-diff"
                class="mt-2.5 overflow-clip rounded-card border border-hairline"
              >
                <app-diff-view [file]="diff" />
              </div>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="m-0 text-ui text-mist">
        No file changed between v{{ from() }} and v{{ to() }}.
      </p>
    }
    @if (unchanged().length > 0) {
      <button
        type="button"
        class="mt-3 -ml-1.5 inline-flex items-center gap-1.5 rounded-small border-0 bg-transparent px-1.5 py-0.5 text-label text-mist hover:bg-wash hover:text-ink"
        [attr.aria-expanded]="showUnchanged()"
        (click)="showUnchanged.set(!showUnchanged())"
      >
        <app-icon [name]="showUnchanged() ? 'up' : 'down'" class="size-3.5" />{{
          unchangedLabel()
        }}
      </button>
      @if (showUnchanged()) {
        <ul class="m-0 mt-1 list-none p-0 pl-6">
          @for (path of unchanged(); track path) {
            <li class="py-0.5 font-mono text-code text-graphite">{{ path }}</li>
          }
        </ul>
      }
    }
  `,
})
export class CompareFilesComponent {
  readonly files = input.required<readonly FileRow[]>();
  readonly unchanged = input.required<readonly string[]>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();

  readonly showUnchanged = signal(false);

  readonly rows = computed(() =>
    this.files().map((file) => ({
      ...file,
      statusWord: STATUS_WORDS[file.status],
      statusClass: STATUS_CLASSES[file.status],
      counted: file.status === 'changed',
      in: `v${file.status === 'removed' ? this.from() : this.to()}`,
      diff:
        file.status === 'changed' && !file.binary && file.hunks.length > 0
          ? interVersionFile(file)
          : undefined,
    })),
  );

  readonly unchangedLabel = computed(() => {
    const count = this.unchanged().length;
    return `${count} unchanged ${count === 1 ? 'file' : 'files'}`;
  });
}
