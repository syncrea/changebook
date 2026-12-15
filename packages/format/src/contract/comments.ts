import * as z from 'zod';

import {
  anchorSchema,
  authorSchema,
  bodyTextSchema,
  commentIdSchema,
  MAX_WAIT_SECONDS,
  placementResultSchema,
  reviewVerdictSchema,
  textQuoteSchema,
  timeSchema,
  versionNumberSchema,
  versionParamSchema,
} from './common.js';

/** A reply, a resolution or a reopening in a thread. */
export const replySchema = z.strictObject({
  id: z.string().min(1),
  author: authorSchema,
  body: z.string(),
  createdAt: timeSchema,
  kind: z.enum(['reply', 'resolved', 'reopened']),
  /** The version that answered, for replies a published version made. */
  version: versionNumberSchema.optional(),
});
export type Reply = z.infer<typeof replySchema>;

/** Where a thread sits in the version asked for. */
export const threadPlacementSchema = z.strictObject({
  version: versionNumberSchema,
  result: placementResultSchema,
  target: z.string().optional(),
});
export type ThreadPlacement = z.infer<typeof threadPlacementSchema>;

/** A pick of a decision as the client sends it: the option's id (add-list-items-and-quick-decisions D7). */
export const choiceInputSchema = z.strictObject({
  option: z.string().min(1),
});
export type ChoiceInput = z.infer<typeof choiceInputSchema>;

/** A pick of a decision as the server keeps and answers it: the option's id and its words then. */
export const choiceSchema = z.strictObject({
  option: z.string().min(1),
  label: z.string().min(1),
});
export type Choice = z.infer<typeof choiceSchema>;

/** A comment and its replies. */
export const threadSchema = z.strictObject({
  id: commentIdSchema,
  anchor: anchorSchema,
  author: authorSchema,
  body: z.string(),
  createdAt: timeSchema,
  draft: z.boolean(),
  state: z.enum(['open', 'resolved']),
  resolvedIn: versionNumberSchema.optional(),
  review: z.number().int().positive().optional(),
  replies: z.array(replySchema),
  placement: threadPlacementSchema,
  /** A decision's pick; the thread's `anchor.options` are the options it chose from. */
  choice: choiceSchema.optional(),
});
export type Thread = z.infer<typeof threadSchema>;

/** `GET /api/bundles/:id/comments?version=&state=`. */
export const threadsQuerySchema = z.strictObject({
  version: versionParamSchema.optional(),
  state: z.enum(['open', 'resolved', 'all']).optional(),
});
export type ThreadsQuery = z.infer<typeof threadsQuerySchema>;

/** `GET /api/bundles/:id/comments`. */
export const threadListSchema = z.strictObject({
  threads: z.array(threadSchema),
});
export type ThreadList = z.infer<typeof threadListSchema>;

/**
 * `POST /api/bundles/:id/comments`: the server takes the snapshot (and a decision's options) itself. With a
 * `choice` the comment is a pick of a decision and `body` (its note) may be left out.
 */
export const createCommentBodySchema = z
  .strictObject({
    version: versionNumberSchema,
    target: z.string().min(1),
    quote: textQuoteSchema.optional(),
    body: bodyTextSchema.optional(),
    draft: z.boolean().optional(),
    choice: choiceInputSchema.optional(),
  })
  .refine((value) => value.body !== undefined || value.choice !== undefined, {
    message: 'a comment has a body, or a choice',
    path: ['body'],
  });
export type CreateCommentBody = z.infer<typeof createCommentBodySchema>;

/** `POST …/replies`. */
export const textBodySchema = z.strictObject({ body: bodyTextSchema });
export type TextBody = z.infer<typeof textBodySchema>;

/** `PATCH /api/bundles/:id/comments/:cid` (own drafts): a new body, a new choice, or both. */
export const editCommentBodySchema = z
  .strictObject({
    body: bodyTextSchema.optional(),
    choice: choiceInputSchema.optional(),
  })
  .refine((value) => value.body !== undefined || value.choice !== undefined, {
    message: 'an edit changes the body, the choice, or both',
  });
export type EditCommentBody = z.infer<typeof editCommentBodySchema>;

/** `POST …/resolve` and `POST …/reopen`, optionally with a reply. */
export const resolveBodySchema = z.strictObject({
  reply: bodyTextSchema.optional(),
});
export type ResolveBody = z.infer<typeof resolveBodySchema>;

/** A review round: the drafts of one session sent with a verdict. */
export const reviewSchema = z.strictObject({
  round: z.number().int().positive(),
  version: versionNumberSchema,
  verdict: reviewVerdictSchema,
  body: z.string().optional(),
  author: authorSchema,
  createdAt: timeSchema,
  threads: z.array(commentIdSchema),
});
export type Review = z.infer<typeof reviewSchema>;

/** `POST /api/bundles/:id/reviews`. */
export const createReviewBodySchema = z.strictObject({
  version: versionNumberSchema,
  verdict: reviewVerdictSchema,
  body: bodyTextSchema.optional(),
});
export type CreateReviewBody = z.infer<typeof createReviewBodySchema>;

/** `GET /api/bundles/:id/reviews?after=&wait=`: `wait` in seconds, at most 120. */
export const reviewsQuerySchema = z.strictObject({
  after: z.coerce.number().int().nonnegative().optional(),
  wait: z.coerce.number().int().nonnegative().max(MAX_WAIT_SECONDS).optional(),
});
export type ReviewsQuery = z.infer<typeof reviewsQuerySchema>;

/** `GET /api/bundles/:id/reviews` (204 at the end of a wait without reviews). */
export const reviewListSchema = z.strictObject({
  reviews: z.array(reviewSchema),
});
export type ReviewList = z.infer<typeof reviewListSchema>;
