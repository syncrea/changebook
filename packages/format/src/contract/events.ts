import * as z from 'zod';

import { bundleStatusSchema, versionNumberSchema } from './common.js';

/** The events of `GET /api/events` (server-sent; the event name is `type`, the data the rest). Only ids travel. */
export const apiEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('bundle-created'), id: z.string() }),
  z.strictObject({ type: z.literal('bundle-deleted'), id: z.string() }),
  z.strictObject({
    type: z.literal('version-published'),
    id: z.string(),
    version: versionNumberSchema,
  }),
  z.strictObject({
    type: z.literal('status-changed'),
    id: z.string(),
    status: bundleStatusSchema,
  }),
  z.strictObject({
    type: z.literal('thread-changed'),
    id: z.string(),
    threadId: z.string(),
  }),
  z.strictObject({
    type: z.literal('review-submitted'),
    id: z.string(),
    round: z.number().int().positive(),
  }),
]);
export type ApiEvent = z.infer<typeof apiEventSchema>;
export type ApiEventType = ApiEvent['type'];
