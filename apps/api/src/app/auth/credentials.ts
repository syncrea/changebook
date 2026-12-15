import { createHash, randomBytes } from 'node:crypto';
import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { z } from 'zod';

/** How long a session lasts after its last use. */
export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
/** `lastUsedAt` is written at most this often. */
export const LAST_USED_STEP_MS = 60 * 60 * 1000;

const hexSchema = z.string().regex(/^[0-9a-f]{64}$/);
const timeSchema = z.iso.datetime({ offset: true });

const credentialSchema = z.strictObject({
  id: z.string().regex(/^[st]_[a-z0-9]{12}$/),
  kind: z.enum(['session', 'token']),
  name: z.string().min(1),
  /** SHA-256 of the secret: the secret itself is never stored. */
  hash: hexSchema,
  /** The fingerprint of the passphrase the credential was made with. */
  fingerprint: hexSchema,
  createdAt: timeSchema,
  lastUsedAt: timeSchema,
});
export type Credential = z.infer<typeof credentialSchema>;

const authFileSchema = z.strictObject({
  version: z.literal(1),
  /** The scrypt salt of the passphrase (not secret; kept so fingerprints stay stable across restarts). */
  salt: z.string().regex(/^[A-Za-z0-9_-]{22,}$/),
  credentials: z.array(credentialSchema),
});
export type AuthFile = z.infer<typeof authFileSchema>;

/** The path of `auth.json` in the data folder. */
export const authFilePath = (dataDir: string): string =>
  join(dataDir, 'auth.json');

/** A secret of a session (`cbs_`) or a token (`cbt_`): 32 random bytes, base64url. */
export const newSecret = (kind: Credential['kind']): string =>
  `${kind === 'session' ? 'cbs_' : 'cbt_'}${randomBytes(32).toString('base64url')}`;

/** A one-time login code (`cbl_`): 32 random bytes, base64url (add-agent-portability D3). */
export const newLoginCode = (): string =>
  `cbl_${randomBytes(32).toString('base64url')}`;

/** What `auth.json` keeps of a secret. */
export const hashSecret = (secret: string): string =>
  createHash('sha256').update(secret).digest('hex');

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A random id of lowercase letters and digits after a prefix (`c_k2q…`), without modulo bias. */
export const randomId = (prefix: string, length: number): string => {
  let id = '';
  while (id.length < length)
    for (const byte of randomBytes(length * 2))
      if (byte < 252 && id.length < length) id += ID_CHARS[byte % 36];
  return `${prefix}${id}`;
};

/** A new credential id: `s_…` for a session, `t_…` for a token. */
export const credentialId = (kind: Credential['kind']): string =>
  randomId(kind === 'session' ? 's_' : 't_', 12);

/**
 * True when a credential may be used: made under the current passphrase, and for a session used within the last
 * 30 days.
 */
export const usable = (
  credential: Credential,
  fingerprint: string,
  now: number,
): boolean =>
  credential.fingerprint === fingerprint &&
  (credential.kind === 'token' ||
    now - Date.parse(credential.lastUsedAt) <= SESSION_IDLE_MS);

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/** Reads `auth.json`; a new one with a fresh salt when there is none. A damaged file throws (fails closed). */
export const readAuthFile = async (path: string): Promise<AuthFile> => {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (isMissing(error))
      return {
        version: 1,
        salt: randomBytes(16).toString('base64url'),
        credentials: [],
      };
    throw error;
  }
  const parsed = authFileSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error(`${path} is not a valid auth file`);
  return parsed.data;
};

/** Writes `auth.json` atomically (a temporary file, flushed, renamed into place), readable by the owner only. */
export const writeAuthFile = async (
  path: string,
  file: AuthFile,
): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  const handle = await open(temporary, 'w', 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(file, null, 2)}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, path);
};
