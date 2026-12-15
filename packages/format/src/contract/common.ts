import * as z from 'zod';

import {
  anchorSchema,
  optionSchema,
  placementResultSchema,
  textQuoteSchema,
} from '../anchors/schema.js';
import { BUNDLE_ID, COMMENT_ID, phaseSchema } from '../schema/bundle.js';
import { findingSchema } from '../schema/finding.js';

/** The API version this contract describes; `GET /api/meta` names it and the CLI checks it. */
export const API_VERSION = 1;

/** The header a cookie-authenticated request other than GET or HEAD carries (`X-Changebook: 1`, CSRF). */
export const CSRF_HEADER = 'X-Changebook';
/** The header with which the CLI names its version. */
export const CLI_HEADER = 'X-Changebook-Cli';

/** The largest comment, reply or review text, in characters. */
export const BODY_CHARS = 20_000;
/** The longest wait for reviews, in seconds. */
export const MAX_WAIT_SECONDS = 120;

/**
 * Every `code` the API answers in a refusal (add-api D3). The schema of a refusal keeps `code` a string, so a client
 * reads a code of a newer server too.
 */
export const API_ERROR_CODES = [
  // any route
  'bad-request',
  'not-found',
  'method-not-allowed',
  'unsupported-media-type',
  'too-large',
  'internal',
  // credentials (D5)
  'unauthenticated',
  'unauthorized',
  'forbidden',
  'csrf',
  'wrong-passphrase',
  'rate-limited',
  'unknown-token',
  'owner-only',
  // changes and versions (D2)
  'invalid-id',
  'invalid-archive',
  'invalid-bundle',
  'id-mismatch',
  'version-conflict',
  'bundle-closed',
  'confirm-mismatch',
  'different-bundles',
  'not-older',
  // comments (D6)
  'unknown-comment',
  'comment-not-open',
  'comment-not-resolved',
  'comment-is-draft',
  'not-a-draft',
  'bad-reference',
  'unresolved-reference',
  'quote-not-found',
  // decisions (add-list-items-and-quick-decisions D7)
  'no-options',
  'unknown-option',
  'choice-from-agent',
  'decision-exists',
  // events (D8)
  'too-many-streams',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** The error shape of every refusal: `{ code, message, details? }`. */
export const apiErrorSchema = z.strictObject({
  code: z.string().min(1),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** The `details` of 400 `invalid-bundle`: the format's findings of the uploaded bundle (errors and warnings). */
export const invalidBundleDetailsSchema = z.strictObject({
  findings: z.array(findingSchema),
});
export type InvalidBundleDetails = z.infer<typeof invalidBundleDetailsSchema>;

/** A time as the API writes it (ISO 8601). */
export const timeSchema = z.iso.datetime({ offset: true });

export const bundleIdSchema = z.string().regex(BUNDLE_ID);
export const commentIdSchema = z.string().regex(COMMENT_ID);
export const versionNumberSchema = z.number().int().positive();
/** A version number in a path or query (`?version=2`). */
export const versionParamSchema = z.coerce.number().int().positive();

/** A change's status on the server (add-api D4). */
export const bundleStatusSchema = z.enum([
  'draft',
  'in-review',
  'changes-requested',
  'approved',
  'merged',
  'closed',
]);
export type BundleStatus = z.infer<typeof bundleStatusSchema>;

/** Who wrote something: the person "Owner" (a session) or an agent (a token's name). */
export const authorSchema = z.strictObject({
  name: z.string().min(1),
  kind: z.enum(['person', 'agent']),
});
export type Author = z.infer<typeof authorSchema>;

export const reviewVerdictSchema = z.enum([
  'request-changes',
  'approve',
  'comment',
]);
export type ReviewVerdict = z.infer<typeof reviewVerdictSchema>;

export const bodyTextSchema = z.string().min(1).max(BODY_CHARS);

export {
  anchorSchema,
  optionSchema,
  phaseSchema,
  placementResultSchema,
  textQuoteSchema,
};
