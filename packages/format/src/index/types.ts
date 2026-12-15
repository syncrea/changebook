import type { Option } from '../markdown/items.js';
import type { DeltaSpec, OpenSpecDoc, Task } from '../openspec/parse.js';
import type { PatchFile } from '../patch/parse.js';
import type { LineRange } from '../references/parse.js';
import type { BundleJson } from '../schema/bundle.js';
import type { Walkthrough } from '../walkthrough/parse.js';

/** The version of the indexer: the server rebuilds stored indexes when it changes. */
export const INDEX_VERSION = 3;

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
  | 'asset';

/** Something a reference can name, with a label for people and its text (a comment's snapshot). */
export interface Target {
  /** The reference in its canonical form, or `bundle`. */
  readonly ref: string;
  readonly kind: TargetKind;
  readonly label: string;
  readonly text: string;
  /** The file's path for diff and code targets: a touched file's after the change, or a context file's. */
  readonly path?: string;
  /** The lines of a line target. */
  readonly lines?: LineRange;
  /** The options of a decision (add-list-items-and-quick-decisions D4): an item, block, section, task or requirement with an option list. */
  readonly options?: readonly Option[];
}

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

/**
 * The index of a bundle (add-bundle-format D10): plain data, so the server can store it as JSON and the web
 * can render from it.
 */
export interface BundleIndex {
  readonly indexVersion: typeof INDEX_VERSION;
  /** `bundle.json` when it is valid. */
  readonly bundle?: BundleJson;
  readonly patch: readonly PatchFile[];
  readonly walkthrough?: Walkthrough;
  readonly openspec?: OpenSpecChange;
  /** The text files under `files/` by their bundle path (`files/after/src/a.ts`, `files/context/src/b.ts`). */
  readonly contents: Readonly<Record<string, string>>;
  /** The paths of the files under `files/context/`, without the folder, sorted (add-plan-phase D4). */
  readonly context: readonly string[];
  /** The paths under `assets/`, without the folder. */
  readonly assets: readonly string[];
  readonly targets: readonly Target[];
  readonly refs: readonly RefUse[];
  /** Per target (canonical reference), the places that refer to it or into it. */
  readonly backlinks: Readonly<Record<string, readonly string[]>>;
}
