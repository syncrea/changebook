import { Component, input, output } from '@angular/core';

import { IconComponent } from '../../shared/icon.component';
import type { IconName } from '../../shared/icons';
import type { TreeChange, TreeNode } from './file-tree';

/** The icon of a change kind, in the tree and the file headers; a plain file for an unchanged one. */
export const CHANGE_ICONS: Readonly<Record<TreeChange, IconName>> = {
  added: 'file-added',
  modified: 'diff',
  deleted: 'file-deleted',
  renamed: 'file-renamed',
  copied: 'file-renamed',
  unchanged: 'file-unchanged',
};

/** The colour of a change kind's icon: green for added, red for deleted, quiet otherwise. */
export const CHANGE_TONES: Readonly<Record<TreeChange, string>> = {
  added: 'text-add-text',
  modified: 'text-mist',
  deleted: 'text-del-text',
  renamed: 'text-mist',
  copied: 'text-mist',
  unchanged: 'text-mist',
};

/**
 * One row of the file tree: a folder, or a file with its change kind (a plain file for an unchanged one), a pencil
 * dot for open threads and `+n −m`. Choosing a file emits `rowSelect`.
 */
@Component({
  selector: 'app-file-tree-row',
  imports: [IconComponent],
  host: { class: 'block' },
  template: `
    @let node = row();
    @if (node.type === 'folder') {
      <div
        class="flex items-center gap-1.5 py-1 pr-2 font-mono text-label text-graphite"
        [style.padding-left.px]="8 + node.depth * 12"
      >
        <app-icon name="folder" class="size-3.5 text-mist" />
        <span class="truncate">{{ node.name }}</span>
      </div>
    } @else {
      <button
        type="button"
        class="flex w-full items-center gap-1.5 rounded-control border-0 bg-transparent py-1 pr-2 text-left font-mono text-label text-charcoal transition-[background-color] duration-(--app-press) ease-app hover:bg-wash aria-[current=true]:bg-inset aria-[current=true]:text-ink"
        [style.padding-left.px]="8 + node.depth * 12"
        [attr.aria-current]="current()"
        [title]="unchanged() ? node.path + ' (unchanged)' : node.path"
        (click)="rowSelect.emit()"
      >
        <app-icon
          [name]="icons[node.change]"
          class="size-3.5"
          [class]="tones[node.change]"
        />
        <span class="min-w-0 flex-1 truncate">{{ node.name }}</span>
        @if (node.threads > 0) {
          <span
            class="size-1.5 shrink-0 rounded-full bg-pencil"
            [attr.aria-label]="node.threads + ' open'"
          ></span>
        }
        <span class="shrink-0 text-caption tabular-nums">
          @if (node.additions > 0) {
            <span class="text-add-text">+{{ node.additions }}</span>
          }
          @if (node.deletions > 0) {
            <span class="text-del-text"> −{{ node.deletions }}</span>
          }
        </span>
      </button>
    }
  `,
})
export class FileTreeRowComponent {
  readonly row = input.required<TreeNode>();
  /** A context file's row (the group "Referenced, unchanged"). */
  readonly unchanged = input(false);
  readonly current = input(false);

  readonly rowSelect = output();

  readonly icons = CHANGE_ICONS;
  readonly tones = CHANGE_TONES;
}
