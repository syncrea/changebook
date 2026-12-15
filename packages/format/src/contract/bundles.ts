import * as z from 'zod';

import type { Comparison } from '../compare/compare.js';
import { INDEX_VERSION, type VersionIndex } from '../index/types.js';
import { LIMITS } from '../limits.js';
import type { PatchFile } from '../patch/parse.js';
import { bundleJsonSchema } from '../schema/bundle.js';
import { findingSchema } from '../schema/finding.js';
import {
  authorSchema,
  bundleStatusSchema,
  phaseSchema,
  timeSchema,
  versionNumberSchema,
  versionParamSchema,
} from './common.js';
import { reviewSchema } from './comments.js';

/** `GET /api/health`. */
export const healthAnswerSchema = z.strictObject({ ok: z.literal(true) });

/** The limits as `GET /api/meta` answers them (the server's, never above the format's). */
export const limitsSchema = z.strictObject({
  archiveBytes: z.number().int().positive(),
  unpackedBytes: z.number().int().positive(),
  entries: z.number().int().positive(),
  touchedFiles: z.number().int().positive(),
  /** Absent from a server before add-plan-phase: the format's default. */
  contextFiles: z.number().int().positive().default(LIMITS.contextFiles),
  patchBytes: z.number().int().positive(),
  fileBytes: z.number().int().positive(),
  documentBytes: z.number().int().positive(),
  assetBytes: z.number().int().positive(),
  diagramChars: z.number().int().positive(),
  references: z.number().int().positive(),
  pathBytes: z.number().int().positive(),
});

/**
 * `GET /api/meta`: the server's version, the API version, the bundle formats it reads, its limits and the version
 * of the indexes it serves.
 */
export const metaAnswerSchema = z.strictObject({
  serverVersion: z.string().min(1),
  apiVersion: z.number().int().positive(),
  formats: z.array(z.number().int().positive()).min(1),
  limits: limitsSchema,
  /**
   * The `indexVersion` of the indexes `versions/:n` answers (lean-version-index): absent from a server before it,
   * which serves version 3.
   */
  indexVersion: z.number().int().positive().optional(),
});
export type MetaAnswer = z.infer<typeof metaAnswerSchema>;

/** `GET /api/bundles?status=&repo=&q=`: `open` (the default) is all but merged and closed. */
export const bundleListQuerySchema = z.strictObject({
  status: z
    .union([z.literal('open'), z.literal('all'), bundleStatusSchema])
    .optional(),
  repo: z.string().min(1).optional(),
  q: z.string().min(1).optional(),
});
export type BundleListQuery = z.infer<typeof bundleListQuerySchema>;

/** A change as listed. */
export const bundleSummarySchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  summary: z.string(),
  repo: z.strictObject({ name: z.string(), branch: z.string().optional() }),
  status: bundleStatusSchema,
  latestVersion: versionNumberSchema,
  author: z.string(),
  createdAt: timeSchema,
  updatedAt: timeSchema,
  openThreads: z.number().int().nonnegative(),
  approvedVersion: versionNumberSchema.optional(),
  /** The latest version's phase (add-plan-phase D2); absent from a server before format 2, read as `build`. */
  phase: phaseSchema.optional(),
});
export type BundleSummary = z.infer<typeof bundleSummarySchema>;

/** `GET /api/bundles`. */
export const bundleListSchema = z.strictObject({
  bundles: z.array(bundleSummarySchema),
});
export type BundleList = z.infer<typeof bundleListSchema>;

/** A published version as listed in a change's details. */
export const versionInfoSchema = z.strictObject({
  version: versionNumberSchema,
  publishedAt: timeSchema,
  publisher: z.string(),
  title: z.string(),
  versionNote: z.string().optional(),
  addresses: z.array(z.string()),
  base: z.string(),
  head: z.string(),
  files: z.number().int().nonnegative(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  warnings: z.number().int().nonnegative(),
  /** The version's phase (add-plan-phase D2); absent from a server before format 2, read as `build`. */
  phase: phaseSchema.optional(),
});
export type VersionInfo = z.infer<typeof versionInfoSchema>;

/** `GET /api/bundles/:id` and `PATCH /api/bundles/:id`. */
export const bundleDetailSchema = bundleSummarySchema.extend({
  versions: z.array(versionInfoSchema),
  reviews: z.array(reviewSchema),
});
export type BundleDetail = z.infer<typeof bundleDetailSchema>;

/** `POST /api/bundles/:id/versions` (201): the body is the archive (`application/gzip`). */
export const publishAnswerSchema = z.strictObject({
  id: z.string().min(1),
  version: versionNumberSchema,
  url: z.string().min(1),
  warnings: z.array(findingSchema),
});
export type PublishAnswer = z.infer<typeof publishAnswerSchema>;

/** What the server keeps about a published version (`versions/<n>.meta.json`). */
export const versionMetaSchema = z.strictObject({
  publishedAt: timeSchema,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().nonnegative(),
  publisher: authorSchema,
  warnings: z.array(findingSchema),
});
export type VersionMeta = z.infer<typeof versionMetaSchema>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * The format's skeleton index as the API serves it (lean-version-index D1): checked by its indexer version only
 * (it is the format's own output).
 */
export const versionIndexSchema = z.custom<VersionIndex>(
  (value) =>
    isRecord(value) &&
    value['indexVersion'] === INDEX_VERSION &&
    Array.isArray(value['files']) &&
    Array.isArray(value['targets']),
  { message: `an index of version ${INDEX_VERSION}` },
);

/** `GET /api/bundles/:id/versions/:n`. */
export const versionAnswerSchema = z.strictObject({
  bundle: bundleJsonSchema,
  index: versionIndexSchema,
  meta: versionMetaSchema,
});
export type VersionAnswer = z.infer<typeof versionAnswerSchema>;

/** One file's parsed diff as the API serves it (the format's own output, checked by shape only). */
export const patchFileSchema = z.custom<PatchFile>(
  (value) =>
    isRecord(value) &&
    typeof value['path'] === 'string' &&
    typeof value['change'] === 'string' &&
    Array.isArray(value['hunks']),
  { message: 'a parsed diff of a file' },
);

/** `GET /api/bundles/:id/versions/:n/diff/<path>` (lean-version-index D3): one touched file's diff. */
export const fileDiffAnswerSchema = z.strictObject({
  path: z.string().min(1),
  diff: patchFileSchema,
});
export type FileDiffAnswer = z.infer<typeof fileDiffAnswerSchema>;

/** `GET /api/bundles/:id/compare?from=&to=`. */
export const compareQuerySchema = z.strictObject({
  from: versionParamSchema,
  to: versionParamSchema,
});
export type CompareQuery = z.infer<typeof compareQuerySchema>;

/** The format's comparison as the API serves it (its own output, checked by shape only). */
export const comparisonSchema = z.custom<Comparison>(
  (value) =>
    isRecord(value) &&
    typeof value['from'] === 'number' &&
    typeof value['to'] === 'number' &&
    Array.isArray(value['files']),
  { message: 'a comparison' },
);

/** `PATCH /api/bundles/:id`. */
export const statusBodySchema = z.strictObject({
  status: z.enum(['draft', 'in-review', 'merged', 'closed']),
});
export type StatusBody = z.infer<typeof statusBodySchema>;

/** `DELETE /api/bundles/:id?confirm=<id>`. */
export const deleteQuerySchema = z.strictObject({ confirm: z.string().min(1) });
export type DeleteQuery = z.infer<typeof deleteQuerySchema>;
