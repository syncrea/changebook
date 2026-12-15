import {
  INTRO_STEP,
  isExternalLink,
  isReference,
  type BlockChange,
  type ChangeStatus,
  type Comparison,
  type DocumentComparison,
  type Hunk,
  type PatchFile,
  type PatchLine,
  type TextHunk,
} from '@changebook/format';
import type {
  BundleDetail,
  Thread,
  VersionInfo,
} from '@changebook/format/contract';
import { diffWordsWithSpace } from 'diff';

import { homeTabOf, parsedOf } from '../../data/references';
import type { RequestFailure } from '../../data/request';
import { shortTime } from '../../shared/time';

/** A link into the change view: the route's commands and its query (`?tab=&at=`, `?thread=`). */
export interface ViewLink {
  readonly commands: readonly (string | number)[];
  readonly queryParams: Readonly<Record<string, string>>;
}

/** The change view at `version`, showing `ref` in its own tab (D2: `?tab=` and `?at=`). */
export const linkTo = (id: string, version: number, ref?: string): ViewLink => {
  const commands = ['/c', id, 'v', version];
  const parsed = ref === undefined ? undefined : parsedOf(ref);
  if (ref === undefined || parsed === undefined)
    return { commands, queryParams: {} };
  const tab = homeTabOf(parsed.kind);
  return {
    commands,
    queryParams: tab === 'walkthrough' ? { at: ref } : { tab, at: ref },
  };
};

/** A thread in the change view at `version` (`?thread=`). */
export const threadLink = (
  id: string,
  version: number,
  thread: string,
): ViewLink => ({
  commands: ['/c', id, 'v', version],
  queryParams: { thread },
});

// ---------------------------------------------------------------------------------------------------------------
// Inline text of notes and replies: plain text, `code`, and links (references and http(s)/mailto only, D8).

/** A piece of a note or a reply, rendered without HTML. */
export type TextPiece =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'code'; readonly text: string }
  | { readonly kind: 'ref'; readonly text: string; readonly link: ViewLink }
  | { readonly kind: 'url'; readonly text: string; readonly href: string };

const INLINE = /`([^`\n]+)`|\[([^\]\n]+)\]\(([^)\s]+)\)/g;

/**
 * Splits a version note or an agent's reply into text, inline code and links. A reference becomes a link into
 * `version` of the change; `http(s)` and `mailto` stay links; any other destination keeps only its words.
 */
export const textPieces = (
  text: string,
  id: string,
  version: number,
): readonly TextPiece[] => {
  const pieces: TextPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > at)
      pieces.push({ kind: 'text', text: text.slice(at, match.index) });
    const [, code, label, destination] = match;
    if (code !== undefined) pieces.push({ kind: 'code', text: code });
    else if (label !== undefined && destination !== undefined) {
      if (isReference(destination) && parsedOf(destination) !== undefined)
        pieces.push({
          kind: 'ref',
          text: label,
          link: linkTo(id, version, destination),
        });
      else if (isExternalLink(destination))
        pieces.push({ kind: 'url', text: label, href: destination });
      else pieces.push({ kind: 'text', text: label });
    }
    at = match.index + match[0].length;
  }
  if (at < text.length) pieces.push({ kind: 'text', text: text.slice(at) });
  return pieces;
};

// ---------------------------------------------------------------------------------------------------------------
// Notes and the threads they answered.

/** A thread a version answered: the owner's remark and the agent's answer. */
export interface AnsweredThread {
  readonly id: string;
  /** The remark, or null when the thread is no longer on the server. */
  readonly remark: readonly TextPiece[] | null;
  readonly author: string;
  /** Where it was asked (a reference), and the link to it in the version it was asked on. */
  readonly where: string | null;
  readonly link: ViewLink | null;
  readonly reply: readonly TextPiece[];
  /** Still open after the answer (the owner did not accept it, or the agent left it open). */
  readonly open: boolean;
}

/** A version after the first: its note and what it answered. */
export interface NoteView {
  readonly version: number;
  readonly when: string;
  readonly publisher: string;
  readonly note: readonly TextPiece[] | null;
  readonly answered: readonly AnsweredThread[];
}

/** The notes of every version after `from` up to `to`, newest last, with the threads each answered. */
export const notesOf = (
  comparison: Comparison,
  versions: readonly VersionInfo[],
  threads: readonly Thread[],
): readonly NoteView[] =>
  comparison.notes.map((note) => {
    const info = versions.find((v) => v.version === note.version);
    return {
      version: note.version,
      when: info === undefined ? '' : shortTime(info.publishedAt),
      publisher: info?.publisher ?? '',
      note:
        note.versionNote === undefined
          ? null
          : textPieces(note.versionNote, comparison.id, note.version),
      answered: note.addresses.map((address): AnsweredThread => {
        const thread = threads.find((t) => t.id === address.comment);
        return {
          id: address.comment,
          remark:
            thread === undefined
              ? null
              : textPieces(thread.body, comparison.id, thread.anchor.version),
          author: thread?.author.name ?? '',
          where: thread?.anchor.target ?? null,
          link:
            thread === undefined
              ? null
              : threadLink(comparison.id, thread.anchor.version, thread.id),
          reply: textPieces(address.reply, comparison.id, note.version),
          open: thread?.state === 'open',
        };
      }),
    };
  });

// ---------------------------------------------------------------------------------------------------------------
// Word diffs of blocks and lines (walkthrough and OpenSpec, D10).

/** A run of words: in both versions, only in the later, or only in the earlier one. */
export interface WordRun {
  readonly op: 'equal' | 'added' | 'removed';
  readonly text: string;
}

/** A part of a text compared: unchanged (folded), added, removed, or changed with its words marked. */
export type TextPart =
  | {
      readonly kind: 'same';
      readonly blocks: readonly (readonly TextPiece[])[];
    }
  | { readonly kind: 'added'; readonly pieces: readonly TextPiece[] }
  | { readonly kind: 'removed'; readonly pieces: readonly TextPiece[] }
  | { readonly kind: 'changed'; readonly words: readonly WordRun[] };

/** Where a compared text lives: the change and the two versions (its links go into the version that has it). */
export interface TextPlace {
  readonly id: string;
  readonly from: number;
  readonly to: number;
}

/** Below this share of words kept, a replaced block reads better as removed and added than as a word diff. */
const KEPT_ENOUGH = 0.4;

const wordRuns = (before: string, after: string): readonly WordRun[] | null => {
  const runs = diffWordsWithSpace(before, after).map(
    (change): WordRun => ({
      op: change.added ? 'added' : change.removed ? 'removed' : 'equal',
      text: change.value,
    }),
  );
  const kept = runs
    .filter((r) => r.op === 'equal')
    .reduce((sum, r) => sum + r.text.trim().length, 0);
  const longer = Math.max(before.trim().length, after.trim().length);
  return longer === 0 || kept / longer >= KEPT_ENOUGH ? runs : null;
};

/**
 * Turns a block diff (equal, removed and added runs) into parts: a removed block followed by an added one becomes
 * one changed block with its words marked when enough of it stayed; the rest stay added or removed. Blocks shown
 * whole keep their inline code and links ({@link textPieces}); a changed block shows its words as written.
 */
export const textParts = (
  changes: readonly BlockChange[],
  place: TextPlace,
): readonly TextPart[] => {
  const later = (text: string): readonly TextPiece[] =>
    textPieces(text, place.id, place.to);
  const earlier = (text: string): readonly TextPiece[] =>
    textPieces(text, place.id, place.from);
  const parts: TextPart[] = [];
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (change === undefined) continue;
    if (change.op === 'equal') {
      parts.push({ kind: 'same', blocks: change.texts.map(later) });
      continue;
    }
    const next = changes[i + 1];
    const removed =
      change.op === 'removed'
        ? change.texts
        : next?.op === 'removed'
          ? next.texts
          : [];
    const added =
      change.op === 'added'
        ? change.texts
        : next?.op === 'added'
          ? next.texts
          : [];
    if (next !== undefined && next.op !== 'equal' && next.op !== change.op) i++;
    const pairs = Math.max(removed.length, added.length);
    for (let k = 0; k < pairs; k++) {
      const before = removed[k];
      const after = added[k];
      const words =
        before !== undefined && after !== undefined
          ? wordRuns(before, after)
          : null;
      if (words !== null) parts.push({ kind: 'changed', words });
      else {
        if (before !== undefined)
          parts.push({ kind: 'removed', pieces: earlier(before) });
        if (after !== undefined)
          parts.push({ kind: 'added', pieces: later(after) });
      }
    }
  }
  return parts;
};

/** The lines of line-diff hunks as block changes (blank lines dropped), for {@link textParts}. */
export const hunkChanges = (
  hunks: readonly TextHunk[],
): readonly BlockChange[] => {
  const changes: { op: BlockChange['op']; texts: string[] }[] = [];
  for (const hunk of hunks)
    for (const line of hunk.lines) {
      const marker = line[0];
      const text = line.slice(1);
      if (text.trim() === '' || marker === '\\') continue;
      const op =
        marker === '+' ? 'added' : marker === '-' ? 'removed' : 'equal';
      const last = changes.at(-1);
      if (last?.op === op) last.texts.push(text);
      else changes.push({ op, texts: [text] });
    }
  return changes;
};

// ---------------------------------------------------------------------------------------------------------------
// Files, steps and the OpenSpec change.

/** What a status says, from the later version's side. */
export const STATUS_WORDS: Readonly<Record<ChangeStatus, string>> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  unchanged: 'Unchanged',
};

/** The colour of a status word: the diff's text colours for added and removed, quiet for the rest. */
export const STATUS_CLASSES: Readonly<Record<ChangeStatus, string>> = {
  added: 'text-add-text',
  removed: 'text-del-text',
  changed: 'text-graphite',
  unchanged: 'text-mist',
};

/** A touched file compared. */
export interface FileRow {
  readonly path: string;
  readonly status: ChangeStatus;
  readonly binary: boolean;
  /** Lines added and removed between the versions' after-contents. */
  readonly additions: number;
  readonly deletions: number;
  /** The file's diff in the version that has it (the later one, the earlier for a file gone). */
  readonly link: ViewLink;
  readonly hunks: readonly TextHunk[];
}

const countLines = (hunks: readonly TextHunk[], marker: string): number =>
  hunks.reduce(
    (sum, h) => sum + h.lines.filter((line) => line[0] === marker).length,
    0,
  );

/** The files of a comparison: the ones that differ, and the paths that did not. */
export const filesOf = (
  comparison: Comparison,
): {
  readonly changed: readonly FileRow[];
  readonly unchanged: readonly string[];
} => ({
  changed: comparison.files
    .filter((f) => f.status !== 'unchanged')
    .map((f) => ({
      path: f.path,
      status: f.status,
      binary: f.binary,
      additions: countLines(f.hunks ?? [], '+'),
      deletions: countLines(f.hunks ?? [], '-'),
      link: linkTo(
        comparison.id,
        f.status === 'removed' ? comparison.from : comparison.to,
        `patch:${f.path}`,
      ),
      hunks: f.hunks ?? [],
    })),
  unchanged: comparison.files
    .filter((f) => f.status === 'unchanged')
    .map((f) => f.path),
});

const KINDS: Readonly<Record<string, PatchLine['kind']>> = {
  ' ': 'context',
  '+': 'add',
  '-': 'del',
};

const patchHunk = (hunk: TextHunk, n: number): Hunk => {
  const lines: PatchLine[] = [];
  let oldLine = hunk.oldStart;
  let newLine = hunk.newStart;
  for (const raw of hunk.lines) {
    const last = lines.at(-1);
    if (raw.startsWith('\\')) {
      if (last !== undefined)
        lines[lines.length - 1] = { ...last, noNewline: true };
      continue;
    }
    const kind = KINDS[raw[0] ?? ''];
    if (kind === undefined) continue;
    const text = raw.slice(1);
    if (kind === 'add') lines.push({ kind, text, newLine: newLine++ });
    else if (kind === 'del') lines.push({ kind, text, oldLine: oldLine++ });
    else lines.push({ kind, text, oldLine: oldLine++, newLine: newLine++ });
  }
  const range = (start: number, count: number): string =>
    count === 1 ? `${start}` : `${start},${count}`;
  return {
    n,
    header: `@@ -${range(hunk.oldStart, hunk.oldLines)} +${range(hunk.newStart, hunk.newLines)} @@`,
    oldStart: hunk.oldStart,
    oldLines: hunk.oldLines,
    newStart: hunk.newStart,
    newLines: hunk.newLines,
    section: '',
    lines,
  };
};

/**
 * A file's diff between two versions (the line diff of its after-contents) as the `PatchFile` the shared diff view
 * shows: numbered lines per side, one hunk per jsdiff hunk.
 */
export const interVersionFile = (row: FileRow): PatchFile => {
  const hunks = row.hunks.map((hunk, i) => patchHunk(hunk, i + 1));
  return {
    path: row.path,
    change: 'modified',
    binary: false,
    additions: row.additions,
    deletions: row.deletions,
    hunks,
    line: 1,
  };
};

/** A walkthrough step or an OpenSpec document or requirement compared. */
export interface TextRow {
  /** The step's slug, the document's reference. */
  readonly key: string;
  /** The step's heading, or the document's address (`design.md`, `greeting › greet-by-name`). */
  readonly title: string;
  /** Whether the title is an address (set in mono). */
  readonly address: boolean;
  readonly status: ChangeStatus;
  /** It in the change view, in the version that has it (the later one, the earlier for one gone). */
  readonly link: ViewLink;
  readonly parts: readonly TextPart[];
}

/** A step's heading; the intro (before the first `##`) has none of its own. */
const headingOf = (slug: string, heading: string): string =>
  heading === '' && slug === INTRO_STEP ? 'Introduction' : heading;

/** The walkthrough's steps: the ones that differ (in the later version's order), and the headings of the rest. */
export const stepsOf = (
  comparison: Comparison,
): {
  readonly changed: readonly TextRow[];
  readonly unchanged: readonly string[];
} => ({
  changed: comparison.steps
    .filter((step) => step.status !== 'unchanged')
    .map(
      (step): TextRow => ({
        key: step.slug,
        title: headingOf(step.slug, step.heading),
        address: false,
        status: step.status,
        link: linkTo(
          comparison.id,
          step.status === 'removed' ? comparison.from : comparison.to,
          `walk:${step.slug}`,
        ),
        parts: textParts(step.blocks ?? [], comparison),
      }),
    ),
  unchanged: comparison.steps
    .filter((step) => step.status === 'unchanged')
    .map((step) => headingOf(step.slug, step.heading)),
});

const specLabel = (ref: string): string => {
  const parsed = parsedOf(ref);
  if (parsed?.kind === 'openspec') return `${parsed.document}.md`;
  if (parsed?.kind === 'spec')
    return parsed.requirement === undefined
      ? `${parsed.capability}/spec.md`
      : `${parsed.capability} › ${parsed.requirement}`;
  return ref;
};

const capabilityOf = (ref: string): string | undefined => {
  const parsed = parsedOf(ref);
  return parsed?.kind === 'spec' ? parsed.capability : undefined;
};

/**
 * The OpenSpec change compared: every document and requirement that differs, and the names of the documents
 * that did not. A delta spec whose requirements
 * changed shows those requirements, not the whole document again.
 */
export const specOf = (
  comparison: Comparison,
): {
  readonly changed: readonly TextRow[];
  readonly unchanged: readonly string[];
} => {
  const differs = comparison.openspec.filter((d) => d.status !== 'unchanged');
  const documents = new Map(
    differs
      .filter((d) => d.ref.startsWith('spec:') && !d.ref.includes('#'))
      .map((d) => [capabilityOf(d.ref), d.status]),
  );
  const withRequirements = new Set(
    differs.filter((d) => d.ref.includes('#')).map((d) => capabilityOf(d.ref)),
  );
  const shown = (d: DocumentComparison): boolean => {
    const capability = capabilityOf(d.ref);
    if (capability === undefined) return true;
    // A requirement of a delta spec that came or went as a whole is in that document's row.
    if (d.ref.includes('#'))
      return (
        documents.get(capability) !== 'added' &&
        documents.get(capability) !== 'removed'
      );
    return d.status !== 'changed' || !withRequirements.has(capability);
  };
  const changed = differs.filter(shown).map((d) => ({
    key: d.ref,
    title: specLabel(d.ref),
    address: true,
    status: d.status,
    link: linkTo(
      comparison.id,
      d.status === 'removed' ? comparison.from : comparison.to,
      d.ref,
    ),
    parts: textParts(hunkChanges(d.hunks ?? []), comparison),
  }));
  const unchanged = comparison.openspec
    .filter((d) => d.status === 'unchanged' && !d.ref.includes('#'))
    .map((d) => specLabel(d.ref));
  return { changed, unchanged };
};

// ---------------------------------------------------------------------------------------------------------------
// The pickers.

/** A version in one of the two pickers (see `compare-picker.component.ts`). */
export interface PickerEntry {
  readonly version: number;
  readonly when: string;
  readonly note: string;
  /** Where picking it goes, or null when it would not make an earlier-to-later pair. */
  readonly link: readonly (string | number)[] | null;
  readonly current: boolean;
}

/** Every version, newest first, for the `from` or the `to` picker of the comparison of `from` and `to`. */
export const pickerEntries = (
  id: string,
  versions: readonly VersionInfo[],
  from: number,
  to: number,
  side: 'from' | 'to',
): readonly PickerEntry[] =>
  [...versions]
    .sort((x, y) => y.version - x.version)
    .map((v) => {
      const fits = side === 'from' ? v.version < to : v.version > from;
      return {
        version: v.version,
        when: shortTime(v.publishedAt),
        note: (v.versionNote ?? v.title).split('\n')[0] ?? '',
        link: fits
          ? [
              '/c',
              id,
              'compare',
              side === 'from' ? v.version : from,
              side === 'to' ? v.version : to,
            ]
          : null,
        current: v.version === (side === 'from' ? from : to),
      };
    });

// ---------------------------------------------------------------------------------------------------------------
// The page.

/** The sections of the page, for the list beside them. */
export type SectionId = 'notes' | 'files' | 'walkthrough' | 'spec';

const SHORT_SHA = 7;

const plural = (count: number, one: string, many = `${one}s`): string =>
  `${count} ${count === 1 ? one : many}`;

/** Everything the compare page shows, from the change's details, the comparison and the threads. */
export const comparePage = (
  detail: BundleDetail,
  comparison: Comparison,
  threads: readonly Thread[],
) => {
  const { id, from, to } = comparison;
  const notes = notesOf(comparison, detail.versions, threads);
  const files = filesOf(comparison);
  const steps = stepsOf(comparison);
  const spec = specOf(comparison);
  const answered = notes.reduce((sum, n) => sum + n.answered.length, 0);
  const hasSpec = comparison.openspec.length > 0;
  const baseOf = (n: number): string =>
    detail.versions.find((v) => v.version === n)?.base.slice(0, SHORT_SHA) ??
    '';
  const facts = [
    plural(answered, 'thread answered', 'threads answered'),
    `${plural(files.changed.length, 'file')} changed`,
    `${plural(steps.changed.length, 'step')} changed`,
    ...(hasSpec
      ? [
          spec.changed.length === 0
            ? 'spec unchanged'
            : `${plural(spec.changed.length, 'spec part')} changed`,
        ]
      : []),
  ];
  const sections: {
    readonly id: SectionId;
    readonly label: string;
    readonly count: number;
  }[] = [
    { id: 'notes', label: 'Notes', count: notes.length },
    { id: 'files', label: 'Files', count: files.changed.length },
    { id: 'walkthrough', label: 'Walkthrough', count: steps.changed.length },
    ...(hasSpec
      ? [{ id: 'spec' as const, label: 'Spec', count: spec.changed.length }]
      : []),
  ];
  return {
    title: detail.title,
    facts: facts.join(' · '),
    fromItems: pickerEntries(id, detail.versions, from, to, 'from'),
    toItems: pickerEntries(id, detail.versions, from, to, 'to'),
    notes,
    notesTitle: notes.length === 1 ? 'Note' : 'Notes',
    files,
    steps,
    spec,
    hasSpec,
    rebase: comparison.baseChanged
      ? { from: baseOf(from), to: baseOf(to) }
      : null,
    sections,
  };
};

/** Why the page cannot show a comparison, in words, or null. `swapped`: the versions came the wrong way round. */
export const compareFailure = (
  error: RequestFailure | null,
  valid: boolean,
  a: number,
  b: number,
): {
  readonly title: string;
  readonly text: string;
  readonly swapped: boolean;
} | null => {
  if (!valid || error?.status === 404)
    return {
      title: 'There is no such change or version.',
      text: 'Check the link, or open the change and pick the versions there.',
      swapped: false,
    };
  if (error === null) return null;
  if (error.code === 'not-older')
    return {
      title:
        a === b ? `Both sides are v${a}.` : `v${a} is not older than v${b}.`,
      text: 'A comparison goes from an earlier version to a later one.',
      swapped: a > b,
    };
  return {
    title: 'The comparison did not load.',
    text: error.message,
    swapped: false,
  };
};
