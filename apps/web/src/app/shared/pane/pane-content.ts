import type { Type } from '@angular/core';
import type {
  Reference,
  ReferenceKind,
  VersionIndex,
} from '@changebook/format';
import type { Thread } from '@changebook/format/contract';

import type { LoadedFiles } from '../../data/file-parts.store';

/**
 * What the context pane gives the part that shows a target (add-web D3). Every pane content component declares
 * exactly these inputs (`input.required` or `input`) and these outputs, and stays pure: no stores, no services.
 */
export interface PaneContentInputs {
  /** The reference as in `?ref=`, e.g. `patch:src/greet.ts#L4-L8`. */
  readonly reference: string;
  /** The same, parsed (`parseTarget` of `@changebook/format`). */
  readonly parsed: Reference;
  /** The version's skeleton index: file summaries, walkthrough, OpenSpec, targets, back-links. */
  readonly index: VersionIndex;
  /**
   * The version's files as they have arrived (lean-version-index D7). The change page loads the file the reference
   * names; a pane content shows a loading line until it is here (`fileLoad`).
   */
  readonly files: LoadedFiles;
  readonly bundleId: string;
  readonly version: number;
  /**
   * The threads that show at their place in this version (`ThreadsStore.placed`: open ones and drafts, resolved
   * ones with "Show resolved", no outdated ones), to dock under their line.
   */
  readonly threads: readonly Thread[];
}

/** What a pane content asks the change page to do. */
export interface PaneContentOutputs {
  /** Open another reference (a line link, a chip inside a requirement); Ctrl/Cmd-click opens its tab. */
  readonly openReference: { readonly ref: string; readonly event?: MouseEvent };
  /** Go back to a place that refers to the target (a gutter bar's list). */
  readonly reveal: string;
}

/** Loads the component that shows one kind of reference in the pane. */
export type PaneContentLoader = () => Promise<Type<unknown>>;

/**
 * Which component shows which kind of reference in the pane. Each entry points at a file its builder owns
 * (apps/web/README.md "Who owns what"); replace the placeholder in that file, not this table.
 */
export const PANE_CONTENT: Readonly<Record<ReferenceKind, PaneContentLoader>> =
  {
    patch: () =>
      import('../diff/diff-pane.component').then((m) => m.DiffPaneComponent),
    code: () =>
      import('../diff/code-pane.component').then((m) => m.CodePaneComponent),
    spec: () =>
      import('../spec/spec-pane.component').then((m) => m.SpecPaneComponent),
    openspec: () =>
      import('../spec/spec-pane.component').then((m) => m.SpecPaneComponent),
    walk: () =>
      import('../walk/walk-pane.component').then((m) => m.WalkPaneComponent),
    asset: () =>
      import('../walk/walk-pane.component').then((m) => m.WalkPaneComponent),
    bundle: () =>
      import('../walk/walk-pane.component').then((m) => m.WalkPaneComponent),
  };
