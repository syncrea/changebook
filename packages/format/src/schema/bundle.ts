import * as z from 'zod';

import { err, ok, type Result } from '../result.js';

/** The bundle format versions this library reads. */
export const FORMATS = [1, 2] as const;
/** The format this library writes (add-plan-phase D1). */
export const FORMAT = 2;

/** A bundle's id: stable across its versions. */
export const BUNDLE_ID = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
/** A comment's id as the server makes them (`c_7k2qm4xd9a`). */
export const COMMENT_ID = /^c_[a-z0-9]{6,32}$/;

const commitSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, '40 hexadecimal characters');

/** What happened to a touched file. */
export const changeKindSchema = z.enum([
  'added',
  'modified',
  'deleted',
  'renamed',
  'copied',
]);
export type ChangeKind = z.infer<typeof changeKindSchema>;

/** One touched file of `bundle.json` (D4). */
export const bundleFileSchema = z
  .strictObject({
    path: z.string().min(1),
    oldPath: z.string().min(1).optional(),
    change: changeKindSchema,
    additions: z.number().int().nonnegative().optional(),
    deletions: z.number().int().nonnegative().optional(),
    binary: z.boolean(),
    before: z.boolean(),
    after: z.boolean(),
    omitted: z.enum(['binary', 'too-large']).optional(),
  })
  .superRefine((file, ctx) => {
    if (
      !file.binary &&
      (file.additions === undefined || file.deletions === undefined)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['additions'],
        message: 'a text file needs additions and deletions',
      });
    if (
      (file.change === 'renamed' || file.change === 'copied') !==
      (file.oldPath !== undefined)
    )
      ctx.addIssue({
        code: 'custom',
        path: ['oldPath'],
        message: 'oldPath is set exactly for renamed and copied files',
      });
    if (file.binary && file.omitted === 'too-large')
      ctx.addIssue({
        code: 'custom',
        path: ['omitted'],
        message: 'a binary file is omitted as "binary"',
      });
    if (!file.binary && file.omitted === 'binary')
      ctx.addIssue({
        code: 'custom',
        path: ['omitted'],
        message: 'a text file is omitted only as "too-large"',
      });
  });
export type BundleFile = z.infer<typeof bundleFileSchema>;

/** A comment a version answers, with the reply (D12). */
export const addressSchema = z.strictObject({
  comment: z.string().regex(COMMENT_ID),
  reply: z.string().min(1).max(20_000),
});
export type Address = z.infer<typeof addressSchema>;

/** What the publisher asks for. */
export const requestedStatusSchema = z.enum(['draft', 'in-review']);

/** What a version is (add-plan-phase D1, D2): a plan, or the build of a change. */
export const phaseSchema = z.enum(['plan', 'build']);
export type Phase = z.infer<typeof phaseSchema>;

const bundleFields = {
  id: z.string().regex(BUNDLE_ID),
  version: z.number().int().positive(),
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(2000),
  repo: z.strictObject({
    name: z.string().min(1).max(80),
    remote: z.string().min(1).optional(),
    branch: z.string().min(1).optional(),
  }),
  base: commitSchema,
  head: commitSchema,
  author: z.string().min(1).max(120),
  status: requestedStatusSchema,
  openspec: z.string().regex(BUNDLE_ID).optional(),
  createdAt: z.iso.datetime({ offset: true }),
  versionNote: z.string().min(1).max(4000).optional(),
  addresses: z.array(addressSchema).optional(),
  files: z.array(bundleFileSchema),
  tool: z.strictObject({
    name: z.string().min(1),
    version: z.string().min(1),
  }),
};

const needsNote = (
  bundle: { readonly version: number; readonly versionNote?: string },
  ctx: z.RefinementCtx,
): void => {
  if (bundle.version >= 2 && bundle.versionNote === undefined)
    ctx.addIssue({
      code: 'custom',
      path: ['versionNote'],
      message: 'versionNote is required from version 2 on',
    });
};

/** `bundle.json` of format 1 (D4): strict, unknown fields are an error. Its phase is `build`. */
export const bundleJsonV1Schema = z
  .strictObject({ format: z.literal(1), ...bundleFields })
  .superRefine(needsNote);
export type BundleJsonV1 = z.infer<typeof bundleJsonV1Schema>;

/** `bundle.json` of format 2 (add-plan-phase D1): format 1 and the version's `phase`. */
export const bundleJsonV2Schema = z
  .strictObject({ format: z.literal(2), phase: phaseSchema, ...bundleFields })
  .superRefine(needsNote);
export type BundleJsonV2 = z.infer<typeof bundleJsonV2Schema>;

/** `bundle.json` of any format this library reads. */
export const bundleJsonSchema = z.discriminatedUnion('format', [
  bundleJsonV1Schema,
  bundleJsonV2Schema,
]);
export type BundleJson = z.infer<typeof bundleJsonSchema>;

/** The phase of a version: its `phase`, `build` for format 1 (add-plan-phase D1). */
export const phaseOf = (bundle: BundleJson): Phase =>
  bundle.format === 1 ? 'build' : bundle.phase;

/** Why `bundle.json` could not be read. */
export interface BundleJsonError {
  readonly code: 'schema' | 'unknown-format';
  readonly message: string;
  /** The fields at fault, as dotted paths (`titel`, `files.0.change`, `versionNote`). */
  readonly fields: readonly string[];
}

const describeIssues = (
  issues: readonly z.core.$ZodIssue[],
): BundleJsonError => {
  const fields = issues.flatMap((issue) => {
    const at = issue.path.map(String).join('.');
    if (issue.code === 'unrecognized_keys')
      return issue.keys.map((key) => (at === '' ? key : `${at}.${key}`));
    return [at === '' ? '(root)' : at];
  });
  const message = issues
    .map((issue) => {
      const at = issue.path.map(String).join('.');
      return at === '' ? issue.message : `${at}: ${issue.message}`;
    })
    .join('; ');
  return { code: 'schema', message, fields };
};

/** Reads `bundle.json`: refuses a format it does not know before it looks at anything else. */
export const readBundleJson = (
  text: string,
): Result<BundleJson, BundleJsonError> => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return err({ code: 'schema', message: `not JSON: ${reason}`, fields: [] });
  }
  const format =
    typeof raw === 'object' && raw !== null && 'format' in raw
      ? raw.format
      : undefined;
  if (format !== undefined && !(FORMATS as readonly unknown[]).includes(format))
    return err({
      code: 'unknown-format',
      message: `bundle format ${JSON.stringify(format)} is not one of ${FORMATS.join(', ')}`,
      fields: ['format'],
    });
  const parsed = (
    format === 2 ? bundleJsonV2Schema : bundleJsonV1Schema
  ).safeParse(raw);
  return parsed.success
    ? ok(parsed.data)
    : err(describeIssues(parsed.error.issues));
};
