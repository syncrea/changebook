import { TestBed } from '@angular/core/testing';
import type { PatchFile } from '@changebook/format';

import {
  contextTree,
  fileTree,
  filterTree,
  treeOrder,
  treeRows,
} from './file-tree';
import { FileTreeComponent } from './file-tree.component';

const file = (path: string): PatchFile => ({
  path,
  change: 'modified',
  binary: false,
  additions: 1,
  deletions: 0,
  hunks: [],
  line: 1,
});

const files = [
  'src/app/data/store.ts',
  'src/app/data/request.ts',
  'src/main.ts',
  'README.md',
  'packages/format/src/patch/parse.ts',
].map(file);

describe('the file tree', () => {
  it('lists folders before files and folds chains of single folders into one path', () => {
    const rows = treeRows(fileTree(files, new Map([['src/main.ts', 2]])));
    expect(rows.map((row) => `${row.depth}:${row.type}:${row.name}`)).toEqual([
      '0:folder:packages/format/src/patch',
      '1:file:parse.ts',
      '0:folder:src',
      '1:folder:app/data',
      '2:file:request.ts',
      '2:file:store.ts',
      '1:file:main.ts',
      '0:file:README.md',
    ]);
    expect(rows.find((row) => row.name === 'main.ts')).toMatchObject({
      threads: 2,
    });
  });

  it('orders the diffs as the tree shows the files', () => {
    expect(treeOrder(fileTree(files))).toEqual([
      'packages/format/src/patch/parse.ts',
      'src/app/data/request.ts',
      'src/app/data/store.ts',
      'src/main.ts',
      'README.md',
    ]);
  });

  it('keeps only matching files and the folders on their way, in any case', () => {
    const rows = treeRows(filterTree(fileTree(files), 'DATA/S'));
    expect(rows.map((row) => row.path)).toEqual([
      'src',
      'src/app/data',
      'src/app/data/store.ts',
    ]);
    expect(filterTree(fileTree(files), '  ')).toEqual(fileTree(files));
  });

  it('lists the files the story refers to that the change does not touch as a tree of their own, unchanged', () => {
    const rows = treeRows(
      contextTree(
        ['src/greet.ts', 'src/cli/args.ts'],
        new Map([['src/greet.ts', 1]]),
      ),
    );
    expect(rows.map((row) => `${row.depth}:${row.type}:${row.name}`)).toEqual([
      '0:folder:src',
      '1:folder:cli',
      '2:file:args.ts',
      '1:file:greet.ts',
    ]);
    expect(rows.at(-1)).toMatchObject({
      change: 'unchanged',
      additions: 0,
      deletions: 0,
      threads: 1,
    });
  });
});

describe('the file tree on screen', () => {
  it('lists the files the story refers to under "Referenced, unchanged" after the touched ones, and opens them apart', () => {
    TestBed.configureTestingModule({});
    const fixture = TestBed.createComponent(FileTreeComponent);
    fixture.componentRef.setInput(
      'nodes',
      fileTree([file('openspec/changes/x/design.md')]),
    );
    fixture.componentRef.setInput('context', contextTree(['src/greet.ts']));
    const chosen: string[] = [];
    fixture.componentInstance.contextSelect.subscribe((path) =>
      chosen.push(`context:${path}`),
    );
    fixture.componentInstance.fileSelect.subscribe((path) =>
      chosen.push(`file:${path}`),
    );
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const group = element.querySelector(
      '[aria-labelledby="file-tree-unchanged"]',
    );
    expect(
      element.querySelector('#file-tree-unchanged')?.textContent,
    ).toContain('Referenced, unchanged');
    const button = group?.querySelector('button') as HTMLButtonElement;
    expect(button.title).toBe('src/greet.ts (unchanged)');
    button.click();
    (element.querySelector('ul button') as HTMLButtonElement).click();
    expect(chosen).toEqual([
      'context:src/greet.ts',
      'file:openspec/changes/x/design.md',
    ]);
  });
});
