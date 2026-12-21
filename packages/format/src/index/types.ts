import type { Option } from '../markdown/items.js';
import type { DeltaSpec, OpenSpecDoc, Task } from '../openspec/parse.js';
import type { PatchFile } from '../patch/parse.js';
import type { LineRange } from '../references/parse.js';
import type { BundleJson, ChangeKind } from '../schema/bundle.js';
import type { Walkthrough } from '../walkthrough/parse.js';

/** The version of the indexer: the server rebuilds stored indexes when it changes. */
export const INDEX_VERSION = 5;

/** What a target is. */
export type TargetKind =
  | 'bundle'
  | 'file-diff'
  | 'hunk'
  | 'diff-lines'
  | 'file'
  | 'file-lines'
  | 'spec'
  | 'requirement'
  | 'scenario'
  | 'document'
  | 'section'
  | 'task'
  | 'step'
  | 'block'
  | 'node'
  | 'item'
  | 'row'
  | 'message'
  | 'note'
  | 'asset';

/**
 * Where a reference points, without its text (lean-version-index D2): what {@link locateReference} answers from
 * the skeleton alone.
 */
export interface Location {
  /** The reference in its canonical form, or `bundle`. */
  readonly ref: string;
  readonly kind: TargetKind;
  readonly label: string;
  /** The file's path for diff and code targets: a touched file's after the change, or a context file's. */
  readonly path?: string;
  /** The lines of a line target. */
  readonly lines?: LineRange;
  /** The options of a decision (add-list-items-and-quick-decisions D4): an item, block, section, task or requirement with an option list. */
  readonly options?: readonly Option[];
}

/** Something a reference can name, with a label for people and its text (a comment's snapshot). */
export interface Target extends Location {
  readonly text: string;
}

/** The kinds of targets whose text is a file's (diff or content): never stored in the index, read from the file's parts. */
export const FILE_TARGET_KINDS: readonly TargetKind[] = [
  'file-diff',
  'hunk',
  'diff-lines',
  'file',
  'file-lines',
];

/** A reference made in the bundle: where, and what it resolves to or why not. */
export interface RefUse {
  /** The reference as written. */
  readonly ref: string;
  /** Where it is made: `walk:<step>/<block>`, `walk:<step>/<block>/<node>`, or the reference of an OpenSpec section. */
  readonly place: string;
  readonly file: string;
  readonly line: number;
  readonly via: 'link' | 'image' | 'click';
  /** The canonical reference of its target, when it resolves. */
  readonly target?: string;
  /** Why it does not resolve. */
  readonly reason?: string;
  /** The closest names that exist, when it does not resolve. */
  readonly suggestions?: readonly string[];
}

/** The OpenSpec change of a bundle. */
export interface OpenSpecChange {
  readonly documents: readonly OpenSpecDoc[];
  readonly tasks: readonly Task[];
  readonly specs: readonly DeltaSpec[];
}

/** A hunk of a touched file's diff, without its lines: its header, its ranges and the rows it shows. */
export interface HunkSummary {
  /** The `@@ … @@` line as written. */
  readonly header: string;
  readonly oldStart: number;
  readonly oldLines: number;
  readonly newStart: number;
  readonly newLines: number;
  /** The lines of the hunk (context, added, deleted). */
  readonly rows: number;
}

/** Where a touched file's `diff --git` section is in `changes.patch`. */
export interface PatchRange {
  /** The offset of its first byte in the UTF-8 bytes of `changes.patch`. */
  readonly start: number;
  /** The offset after its last byte (the next section's start, or the patch's length). */
  readonly end: number;
  /** The 1-based line of its `diff --git` in the patch. */
  readonly line: number;
}

/**
 * A touched file of a version without its diff lines and contents (lean-version-index D1): what the views,
 * locating, back-links, checks and compare need.
 */
export interface FileSummary {
  /** The path after the change; for a deleted file the path it had. */
  readonly path: string;
  /** The path before the change, for renamed and copied files. */
  readonly oldPath?: string;
  readonly change: ChangeKind;
  readonly binary: boolean;
  /** Why `files/` leaves the file out, as `bundle.json` says. */
  readonly omitted?: 'binary' | 'too-large';
  /** The `index` line's object ids and mode, as git wrote them: only without a {@link hash} (compare's fallback). */
  readonly index?: string;
  /** The mode after the change: only without a {@link hash} (compare's fallback). */
  readonly newMode?: string;
  readonly added: number;
  readonly deleted: number;
  readonly hunks: readonly HunkSummary[];
  /** The runs of consecutive added or deleted lines (`changedRuns`). */
  readonly runs: readonly LineRange[];
  /** The rows the whole diff shows (the lines of all its hunks). */
  readonly rows: number;
  /** The line counts of the contents bundled under `files/before` (`old`) and `files/after` (`new`). */
  readonly lines: { readonly old?: number; readonly new?: number };
  /** The SHA-256 (hex) of the final content's bytes (the after-content; a deleted file's before-content), when bundled. */
  readonly hash?: string;
  /** Its section of `changes.patch`. */
  readonly patch: PatchRange;
}

/** A file bundled for context (add-plan-phase D4): its path and line count. */
export interface ContextFile {
  readonly path: string;
  readonly lines: number;
}

/**
 * The stored and served index of a version (lean-version-index D1): a skeleton of plain data whose size grows with
 * the number of files, not with their text. Diff, hunk, run and `code:` targets are not stored: `locateReference`
 * and `targetsOf` derive them from the summaries, and `readTarget` reads their text from the file's parts.
 */
export interface VersionIndex {
  readonly indexVersion: typeof INDEX_VERSION;
  /** `bundle.json` when it is valid. */
  readonly bundle?: BundleJson;
  readonly walkthrough?: Walkthrough;
  readonly openspec?: OpenSpecChange;
  /** One summary per touched file, in the order of the patch. */
  readonly files: readonly FileSummary[];
  /** The paths of the files under `files/context/`, without the folder, sorted (add-plan-phase D4). */
  readonly context: readonly string[];
  /** The context files with their line counts, in the order of {@link context}. */
  readonly contextFiles: readonly ContextFile[];
  /** The paths under `assets/`, without the folder. */
  readonly assets: readonly string[];
  /** The targets that are not files (steps, blocks, nodes, items, rows, messages, notes, specs, documents, tasks, assets, `bundle`), with their text. */
  readonly targets: readonly Target[];
  readonly refs: readonly RefUse[];
  /** Per target (canonical reference), the places that refer to it or into it. */
  readonly backlinks: Readonly<Record<string, readonly string[]>>;
}

/** What the text of one file's targets is read from: its parsed diff and its contents (a context file's in `new`). */
export interface FilePart {
  readonly diff?: PatchFile;
  readonly contents?: { readonly old?: string; readonly new?: string };
}

/**
 * The parts of a version's files by path (a touched file's path after the change, or a context file's path):
 * `undefined` when that file is not loaded (lean-version-index D2).
 */
export type FileParts = (path: string) => FilePart | undefined;

/** A version's skeleton and the parts of its files: what reading text, placing and comparing take. */
export type VersionSource = VersionIndex & { readonly parts: FileParts };

/** What {@link indexBundle} answers: the skeleton and every file's parts from the file map. */
export interface IndexedBundle {
  readonly index: VersionIndex;
  readonly parts: FileParts;
}
