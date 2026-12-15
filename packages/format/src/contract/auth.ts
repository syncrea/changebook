import * as z from 'zod';

import { timeSchema } from './common.js';

/**
 * `POST /api/session`: logs the web in (204 and a cookie) with the passphrase, or with a one-time login code a CLI
 * asked for (`POST /api/login-codes`, add-agent-portability D3).
 */
export const loginBodySchema = z.union([
  z.strictObject({ passphrase: z.string().min(1) }),
  z.strictObject({ code: z.string().min(1).max(200) }),
]);
export type LoginBody = z.infer<typeof loginBodySchema>;

/** `POST /api/login-codes` (201, a token caller only): a code for one browser login, valid for a minute. */
export const loginCodeSchema = z.strictObject({
  code: z.string().min(1),
  expiresAt: timeSchema,
});
export type LoginCode = z.infer<typeof loginCodeSchema>;

/** `GET /api/session`: who the caller is. */
export const sessionAnswerSchema = z.strictObject({
  kind: z.enum(['session', 'token']),
  name: z.string().min(1),
});
export type SessionAnswer = z.infer<typeof sessionAnswerSchema>;

/** `POST /api/tokens`: a named agent token for the passphrase. */
export const createTokenBodySchema = z.strictObject({
  passphrase: z.string().min(1),
  name: z.string().min(1).max(120),
});
export type CreateTokenBody = z.infer<typeof createTokenBodySchema>;

/** `POST /api/tokens` (201): the token, shown this once. */
export const createdTokenSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  token: z.string().min(1),
  createdAt: timeSchema,
});
export type CreatedToken = z.infer<typeof createdTokenSchema>;

/** A token as listed, without its value. */
export const tokenInfoSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: timeSchema,
  lastUsedAt: timeSchema.optional(),
});
export type TokenInfo = z.infer<typeof tokenInfoSchema>;

/** `GET /api/tokens`. */
export const tokenListSchema = z.strictObject({
  tokens: z.array(tokenInfoSchema),
});
export type TokenList = z.infer<typeof tokenListSchema>;
