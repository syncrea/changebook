import {
  locateReference,
  readTarget,
  type ReferenceKind,
  type VersionIndex,
} from '@changebook/format';

import type { IconName } from '../icons';
import { fileLoad, type LoadedFiles } from '../../data/file-parts.store';
import { parsedOf } from '../../data/references';

/** The preview of a reference on hover (D4): its label and the start of its text. */
export interface RefPreviewContent {
  readonly icon: IconName;
  readonly label: string;
  readonly text: string;
  /** Code and diffs show in mono, as lines; prose as a paragraph. */
  readonly code: boolean;
  /** Lines left out after the first {@link PREVIEW_LINES}. */
  readonly more: number;
  /** A file's text still on its way, or (`failed`) that could not be loaded: the preview shows a line saying so. */
  readonly loading?: 'loading' | 'failed';
}

/** At most this many lines of a diff or file show in a preview. */
export const PREVIEW_LINES = 12;
const PROSE_CHARS = 420;

const ICONS: Readonly<Record<ReferenceKind, IconName>> = {
  patch: 'diff',
  code: 'code',
  spec: 'spec',
  openspec: 'design',
  walk: 'walkthrough',
  asset: 'image',
  bundle: 'walkthrough',
};

/**
 * What a reference's preview shows, or undefined when it does not resolve. A diff's or a file's text comes from
 * `files`; until it is there the preview names the target and says it is loading (lean-version-index D7).
 */
export const previewOf = (
  index: VersionIndex,
  files: LoadedFiles,
  ref: string,
): RefPreviewContent | undefined => {
  const parsed = parsedOf(ref);
  const located = locateReference(index, ref);
  if (parsed === undefined || !located.ok) return undefined;
  const code = parsed.kind === 'patch' || parsed.kind === 'code';
  const target = readTarget(index, files.parts, ref);
  if (!target.ok) {
    const path = located.value.path;
    if (target.error.code !== 'not-loaded' || path === undefined)
      return undefined;
    const load = fileLoad(files, path);
    return {
      icon: ICONS[parsed.kind],
      label: located.value.label,
      text: '',
      code,
      more: 0,
      loading: load === 'failed' ? 'failed' : 'loading',
    };
  }
  if (code) {
    const lines = target.value.text.replace(/\n+$/, '').split('\n');
    return {
      icon: ICONS[parsed.kind],
      label: target.value.label,
      text: lines.slice(0, PREVIEW_LINES).join('\n'),
      code,
      more: Math.max(0, lines.length - PREVIEW_LINES),
    };
  }
  const paragraph = target.value.text.trim().split(/\n\s*\n/)[0] ?? '';
  const text =
    paragraph.length > PROSE_CHARS
      ? `${paragraph.slice(0, PROSE_CHARS - 1).trimEnd()}…`
      : paragraph;
  return {
    icon: ICONS[parsed.kind],
    label: target.value.label,
    text,
    code,
    more: 0,
  };
};
