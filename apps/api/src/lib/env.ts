import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { z } from 'zod';

import {
  err,
  LIMITS,
  messageOf,
  ok,
  type Limits,
  type Result,
} from '@changebook/format';

/** Where the server listens unless told otherwise: loopback in development; the image sets 0.0.0.0. */
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 3000;
/** The shortest passphrase the server starts with (add-api D5). */
export const MIN_PASSPHRASE_CHARS = 12;

const MIB = 1024 * 1024;

const flagSchema = z
  .enum(['0', '1', 'true', 'false', ''])
  .optional()
  .transform((value) => value === '1' || value === 'true');

const envSchema = z.object({
  HOST: z.string().min(1).default(DEFAULT_HOST),
  PORT: z.coerce.number().int().min(1).max(65_535).default(DEFAULT_PORT),
  CHANGEBOOK_DATA: z.string().min(1),
  CHANGEBOOK_PASSPHRASE: z.string().optional(),
  CHANGEBOOK_PASSPHRASE_FILE: z.string().min(1).optional(),
  CHANGEBOOK_TRUST_PROXY: flagSchema,
  CHANGEBOOK_WEB_DIR: z.string().min(1).optional(),
  CHANGEBOOK_MAX_ARCHIVE_MB: z.coerce.number().positive().optional(),
});

/** Where to listen. */
export interface Listen {
  readonly host: string;
  readonly port: number;
}

/** The server's configuration, read once from the environment (add-api task 1.1). */
export interface ServerConfig {
  readonly listen: Listen;
  /** The data folder (D1), absolute. */
  readonly dataDir: string;
  /** The one passphrase; never written anywhere, never logged. */
  readonly passphrase: string;
  /** Behind a proxy: the scheme and the client's address come from `X-Forwarded-*` (D5). */
  readonly trustProxy: boolean;
  /** The built web's folder (D9), absolute; nothing is served outside `/api` without it. */
  readonly webDir?: string;
  /** The server's limits: the format's, lowered by `CHANGEBOOK_MAX_ARCHIVE_MB` (D10). */
  readonly limits: Limits;
}

/** The format's limits with the archive limit lowered to `maxArchiveMb`, never raised. */
export const serverLimits = (maxArchiveMb?: number): Limits =>
  maxArchiveMb === undefined
    ? LIMITS
    : {
        ...LIMITS,
        archiveBytes: Math.max(
          1,
          Math.min(LIMITS.archiveBytes, Math.floor(maxArchiveMb * MIB)),
        ),
      };

const issuesOf = (error: z.ZodError): string =>
  error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');

const readPassphrase = (
  value: string | undefined,
  file: string | undefined,
): Result<string, string> => {
  if (value !== undefined && value !== '' && file !== undefined)
    return err(
      'set CHANGEBOOK_PASSPHRASE or CHANGEBOOK_PASSPHRASE_FILE, not both',
    );
  let passphrase = value ?? '';
  if (file !== undefined) {
    try {
      // A secret file usually ends with a line break that is not part of the passphrase.
      passphrase = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
    } catch (error) {
      return err(`cannot read CHANGEBOOK_PASSPHRASE_FILE: ${messageOf(error)}`);
    }
  }
  if ([...passphrase].length < MIN_PASSPHRASE_CHARS)
    return err(
      `the passphrase (CHANGEBOOK_PASSPHRASE or CHANGEBOOK_PASSPHRASE_FILE) must have at least ${MIN_PASSPHRASE_CHARS} characters`,
    );
  return ok(passphrase);
};

/**
 * Reads every `CHANGEBOOK_*` variable (and `HOST`, `PORT`). The passphrase comes from `CHANGEBOOK_PASSPHRASE` or the
 * file `CHANGEBOOK_PASSPHRASE_FILE` names (a Docker secret); under 12 characters the server refuses to start.
 * Messages never hold the passphrase.
 */
export const readConfig = (
  env: NodeJS.ProcessEnv,
): Result<ServerConfig, string> => {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) return err(issuesOf(parsed.error));
  const vars = parsed.data;
  const passphrase = readPassphrase(
    vars.CHANGEBOOK_PASSPHRASE,
    vars.CHANGEBOOK_PASSPHRASE_FILE,
  );
  if (!passphrase.ok) return passphrase;
  return ok({
    listen: { host: vars.HOST, port: vars.PORT },
    dataDir: resolve(vars.CHANGEBOOK_DATA),
    passphrase: passphrase.value,
    trustProxy: vars.CHANGEBOOK_TRUST_PROXY,
    ...(vars.CHANGEBOOK_WEB_DIR === undefined
      ? {}
      : { webDir: resolve(vars.CHANGEBOOK_WEB_DIR) }),
    limits: serverLimits(vars.CHANGEBOOK_MAX_ARCHIVE_MB),
  });
};
