import * as z from 'zod';

/** How much a finding weighs: an error blocks packing and publishing, a warning does not. */
export const severitySchema = z.enum(['error', 'warning']);
export type Severity = z.infer<typeof severitySchema>;

/**
 * What a check found (bundle-checks): a stable `code`, a message for people, and where it is (a file of the
 * bundle and a 1-based line, when there is one). `details` carries data a machine can use (the paths of
 * unreferenced files, the closest slugs of an unresolved reference).
 */
export const findingSchema = z.strictObject({
  severity: severitySchema,
  code: z.string().regex(/^[a-z][a-z0-9-]*$/),
  message: z.string(),
  file: z.string().optional(),
  line: z.number().int().positive().optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type Finding = z.infer<typeof findingSchema>;

/** Whether findings let a bundle pass: no error among them. */
export const passes = (findings: readonly Finding[]): boolean =>
  findings.every((finding) => finding.severity !== 'error');
