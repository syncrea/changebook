import { Component, computed, input, output } from '@angular/core';

import { FieldDirective } from '../../shared/field.directive';
import { IconComponent } from '../../shared/icon.component';
import { filterTree, treeRows, type TreeNode } from './file-tree';
import { FileTreeRowComponent } from './file-tree-row.component';

/**
 * The file tree of the Changes tab (add-web D6): a filter field, then folders (chains folded into one path) and
 * files with their change kind, `+n −m` and a pencil dot for open threads. Choosing a file goes to its diff. The
 * files the story refers to that the change does not touch follow in a group "Referenced, unchanged"
 * (add-plan-phase D6); choosing one opens it whole in the pane.
 */
@Component({
  selector: 'app-file-tree',
  imports: [FieldDirective, FileTreeRowComponent, IconComponent],
  host: { class: 'flex flex-col gap-2' },
  template: `
    <label class="relative block">
      <span class="sr-only">Filter files</span>
      <app-icon
        name="search"
        class="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-mist"
      />
      <input
        appField
        type="search"
        class="w-full pl-8 text-note"
        placeholder="Filter files"
        autocomplete="off"
        [value]="query()"
        (input)="queryChange.emit($any($event.target).value)"
      />
    </label>
    @if (rows().length === 0 && contextRows().length === 0) {
      <p class="m-0 px-2 py-1 text-note text-mist">No file matches.</p>
    }
    <ul class="m-0 flex list-none flex-col p-0" aria-label="Changed files">
      @for (row of rows(); track row.path + row.type) {
        <li>
          <app-file-tree-row
            [row]="row"
            [unchanged]="false"
            [current]="row.path === current()"
            (rowSelect)="fileSelect.emit(row.path)"
          />
        </li>
      }
    </ul>
    @if (contextRows().length > 0) {
      <h3
        id="file-tree-unchanged"
        class="m-0 mt-1 border-t border-seam px-2 pt-2.5 pb-0.5 text-label font-medium text-mist"
      >
        Referenced, unchanged
      </h3>
      <ul
        class="m-0 flex list-none flex-col p-0"
        aria-labelledby="file-tree-unchanged"
      >
        @for (row of contextRows(); track row.path + row.type) {
          <li>
            <app-file-tree-row
              [row]="row"
              [unchanged]="true"
              [current]="row.path === current()"
              (rowSelect)="contextSelect.emit(row.path)"
            />
          </li>
        }
      </ul>
    }
  `,
})
export class FileTreeComponent {
  readonly nodes = input.required<readonly TreeNode[]>();
  /** The group "Referenced, unchanged": the context files' tree. */
  readonly context = input<readonly TreeNode[]>([]);
  readonly current = input<string | null>(null);
  readonly query = input('');

  readonly fileSelect = output<string>();
  /** A context file chosen: it opens whole in the pane. */
  readonly contextSelect = output<string>();
  readonly queryChange = output<string>();

  readonly rows = computed(() =>
    treeRows(filterTree(this.nodes(), this.query())),
  );
  readonly contextRows = computed(() =>
    treeRows(filterTree(this.context(), this.query())),
  );
}
