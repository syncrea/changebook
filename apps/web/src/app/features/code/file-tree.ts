import type { ChangeKind, FileSummary } from '@changebook/format';

/** What happened to a file in the tree: a change kind, or `unchanged` for a context file (add-plan-phase D6). */
export type TreeChange = ChangeKind | 'unchanged';

/** A touched file (or a context file) in the tree. */
export interface TreeFile {
  readonly type: 'file';
  readonly path: string;
  /** The last part of the path. */
  readonly name: string;
  readonly change: TreeChange;
  readonly additions: number;
  readonly deletions: number;
  /** Open threads on its lines or on the file. */
  readonly threads: number;
  /** How deep it sits, for the indent. */
  readonly depth: number;
}

/** A folder in the tree; folders with one folder and no file inside are folded into one path (`src/app/data`). */
export interface TreeFolder {
  readonly type: 'folder';
  readonly path: string;
  readonly name: string;
  readonly depth: number;
  readonly children: readonly TreeNode[];
}

export type TreeNode = TreeFile | TreeFolder;

/** What the tree needs of a file (a touched file's summary). */
type Entry = Pick<FileSummary, 'path' | 'added' | 'deleted'> & {
  readonly change: TreeChange;
};

interface Draft {
  readonly folders: Map<string, Draft>;
  readonly files: Entry[];
}

const draftOf = (files: readonly Entry[]): Draft => {
  const root: Draft = { folders: new Map(), files: [] };
  for (const file of files) {
    let at = root;
    for (const part of file.path.split('/').slice(0, -1)) {
      let next = at.folders.get(part);
      if (next === undefined) {
        next = { folders: new Map(), files: [] };
        at.folders.set(part, next);
      }
      at = next;
    }
    at.files.push(file);
  }
  return root;
};

const nodesOf = (
  draft: Draft,
  prefix: string,
  depth: number,
  threads: ReadonlyMap<string, number>,
): readonly TreeNode[] => {
  const folders = [...draft.folders.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, inner]): TreeFolder => {
      let label = name;
      let folder = inner;
      // Fold a chain of single folders into one path.
      while (folder.files.length === 0 && folder.folders.size === 1) {
        const [[next, deeper]] = [...folder.folders.entries()] as [
          [string, Draft],
        ];
        label = `${label}/${next}`;
        folder = deeper;
      }
      const path = `${prefix}${label}`;
      return {
        type: 'folder',
        path,
        name: label,
        depth,
        children: nodesOf(folder, `${path}/`, depth + 1, threads),
      };
    });
  const files = [...draft.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map(
      (file): TreeFile => ({
        type: 'file',
        path: file.path,
        name: file.path.split('/').at(-1) ?? file.path,
        change: file.change,
        additions: file.added,
        deletions: file.deleted,
        threads: threads.get(file.path) ?? 0,
        depth,
      }),
    );
  return [...folders, ...files];
};

/**
 * The file tree of the Changes tab (add-web D6): folders first, then files, by name; chains of single folders
 * folded into one path; each file with its change kind, its counts and its open threads.
 */
export const fileTree = (
  files: readonly Entry[],
  threads: ReadonlyMap<string, number> = new Map(),
): readonly TreeNode[] => nodesOf(draftOf(files), '', 0, threads);

/**
 * The Changes tab's group "Referenced, unchanged" (add-plan-phase D6): the context files, the files the story refers
 * to that the change does not touch, as a tree of their own like {@link fileTree}'s.
 */
export const contextTree = (
  paths: readonly string[],
  threads: ReadonlyMap<string, number> = new Map(),
): readonly TreeNode[] =>
  nodesOf(
    draftOf(
      paths.map((path) => ({
        path,
        change: 'unchanged',
        added: 0,
        deleted: 0,
      })),
    ),
    '',
    0,
    threads,
  );

/** The files of a tree in the order it shows them (the order of the diffs and of `j`/`k`). */
export const treeOrder = (nodes: readonly TreeNode[]): readonly string[] =>
  nodes.flatMap((node) =>
    node.type === 'file' ? [node.path] : treeOrder(node.children),
  );

/**
 * The tree with only the files whose path holds `query` (any case), and the folders on their way. An empty query
 * keeps everything.
 */
export const filterTree = (
  nodes: readonly TreeNode[],
  query: string,
): readonly TreeNode[] => {
  const q = query.trim().toLowerCase();
  if (q === '') return nodes;
  return nodes.flatMap((node): TreeNode[] => {
    if (node.type === 'file')
      return node.path.toLowerCase().includes(q) ? [node] : [];
    const children = filterTree(node.children, q);
    return children.length === 0 ? [] : [{ ...node, children }];
  });
};

/** The tree as the rows it shows, depth first. */
export const treeRows = (nodes: readonly TreeNode[]): readonly TreeNode[] =>
  nodes.flatMap((node) =>
    node.type === 'file' ? [node] : [node, ...treeRows(node.children)],
  );
