import * as z from 'zod';

/** How much text around a quote an anchor keeps on each side. */
export const QUOTE_CONTEXT = 32;

/** Selected text inside a target (W3C TextQuoteSelector). */
export const textQuoteSchema = z.strictObject({
  exact: z.string().min(1).max(4000),
  prefix: z.string().max(QUOTE_CONTEXT),
  suffix: z.string().max(QUOTE_CONTEXT),
});
export type TextQuote = z.infer<typeof textQuoteSchema>;

/** One option of a decision as an anchor keeps it (add-list-items-and-quick-decisions D7). */
export const optionSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  recommended: z.boolean().optional(),
});

/**
 * Where a comment sits (add-bundle-format D13); it never changes after the comment is made. A comment on a
 * decision keeps its options as they were (`options`).
 */
export const anchorSchema = z.strictObject({
  version: z.number().int().positive(),
  target: z.string().min(1),
  quote: textQuoteSchema.optional(),
  snapshot: z.string(),
  options: z.array(optionSchema).readonly().optional(),
});
export type Anchor = z.infer<typeof anchorSchema>;

/** Where a comment of an earlier version belongs in a later one. */
export const placementResultSchema = z.enum([
  'same',
  'moved',
  'changed',
  'outdated',
]);
export type PlacementResult = z.infer<typeof placementResultSchema>;
