import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { anchorSchema, COMMENT_ID } from '@changebook/format';
import {
  authorSchema,
  bundleStatusSchema,
  choiceSchema,
  reviewVerdictSchema,
  timeSchema,
  versionNumberSchema,
} from '@changebook/format/contract';

import { appendLine } from '../../lib/files.js';

const commentId = z.string().regex(COMMENT_ID);
const replyId = z.string().min(1);

/** What every line of a bundle's `log.jsonl` has: an id, a time, and who did it (add-api D1). */
const base = {
  id: z.string().min(1),
  at: timeSchema,
  author: authorSchema,
};

/** A version was published; it carries the status it asked for and the replies and resolutions of its `addresses`. */
const versionPublishedSchema = z.strictObject({
  ...base,
  type: z.literal('version-published'),
  version: versionNumberSchema,
  status: z.enum(['draft', 'in-review']),
  addresses: z.array(
    z.strictObject({ comment: commentId, reply: replyId, body: z.string() }),
  ),
});

/** The status was set (`PATCH /api/bundles/:id`). */
const statusSchema = z.strictObject({
  ...base,
  type: z.literal('status'),
  status: bundleStatusSchema,
});

/**
 * A comment opened a thread; a draft belongs to the session that wrote it (`session`: its id). A decision's pick
 * carries its `choice` (the option's id and words, from the version's index); its `body` is the note, maybe empty.
 */
const commentSchema = z.strictObject({
  ...base,
  type: z.literal('comment'),
  comment: commentId,
  anchor: anchorSchema,
  body: z.string(),
  draft: z.boolean(),
  session: z.string().min(1).optional(),
  choice: choiceSchema.optional(),
});

/** A draft's text, its choice, or both were changed. */
const commentEditedSchema = z
  .strictObject({
    ...base,
    type: z.literal('comment-edited'),
    comment: commentId,
    body: z.string().optional(),
    choice: choiceSchema.optional(),
  })
  .refine((line) => line.body !== undefined || line.choice !== undefined, {
    message: 'an edit changes the body, the choice, or both',
  });

/** A draft was deleted. */
const draftDeletedSchema = z.strictObject({
  ...base,
  type: z.literal('draft-deleted'),
  comment: commentId,
});

/** A reply in a thread. */
const replySchema = z.strictObject({
  ...base,
  type: z.literal('reply'),
  comment: commentId,
  reply: replyId,
  body: z.string(),
});

/** A thread was resolved or reopened, optionally with a reply (`reply`: its id, `body`: its text). */
const resolutionFields = {
  ...base,
  comment: commentId,
  reply: replyId.optional(),
  body: z.string().optional(),
};
const resolvedSchema = z.strictObject({
  ...resolutionFields,
  type: z.literal('resolved'),
});
const reopenedSchema = z.strictObject({
  ...resolutionFields,
  type: z.literal('reopened'),
});

/** A review round: the drafts of one session sent with a verdict. */
const reviewSchema = z.strictObject({
  ...base,
  type: z.literal('review'),
  round: z.number().int().positive(),
  version: versionNumberSchema,
  verdict: reviewVerdictSchema,
  body: z.string().optional(),
  threads: z.array(commentId),
  session: z.string().min(1).optional(),
});

/** One line of a bundle's `log.jsonl`: every change of a bundle that is not a version's files. */
export const logEntrySchema = z.discriminatedUnion('type', [
  versionPublishedSchema,
  statusSchema,
  commentSchema,
  commentEditedSchema,
  draftDeletedSchema,
  replySchema,
  resolvedSchema,
  reopenedSchema,
  reviewSchema,
]);
export type LogEntry = z.infer<typeof logEntrySchema>;
export type LogEntryType = LogEntry['type'];
/** The entry of one type. */
export type LogEntryOf<T extends LogEntryType> = Extract<LogEntry, { type: T }>;

/** A line of a log that could not be read, with its 1-based number. */
export interface LogProblem {
  readonly line: number;
  readonly message: string;
}

/** What {@link readLog} found: the entries, and the lines it left out. */
export interface ReadLog {
  readonly entries: readonly LogEntry[];
  readonly problems: readonly LogProblem[];
}

/**
 * Parses a log's text. A line that is not a valid entry is left out and named in `problems` (a crash can cut
 * the last line short; an older server may not know a newer type), so one bad line never hides the others.
 */
export const parseLog = (text: string): ReadLog => {
  const entries: LogEntry[] = [];
  const problems: LogProblem[] = [];
  text.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      problems.push({ line: i + 1, message: 'not JSON' });
      return;
    }
    const parsed = logEntrySchema.safeParse(raw);
    if (parsed.success) entries.push(parsed.data);
    else
      problems.push({
        line: i + 1,
        message: parsed.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; '),
      });
  });
  return { entries, problems };
};

/** Reads a log file; a missing file is an empty log. */
export const readLog = async (path: string): Promise<ReadLog> => {
  try {
    return parseLog(await readFile(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      return { entries: [], problems: [] };
    throw error;
  }
};

/** Appends one entry (checked against the schema), flushed before it returns; see {@link appendLine}. */
export const appendLogEntry = async (
  path: string,
  entry: LogEntry,
): Promise<void> => {
  await appendLine(path, JSON.stringify(logEntrySchema.parse(entry)));
};
