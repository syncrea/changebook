import { createHmac, scrypt, timingSafeEqual } from 'node:crypto';

import { MIN_PASSPHRASE_CHARS } from '../../lib/env.js';

/** Why a passphrase is not good enough (never quoting it); undefined when it is. */
export const passphraseProblem = (passphrase: string): string | undefined =>
  [...passphrase].length < MIN_PASSPHRASE_CHARS
    ? `the passphrase must have at least ${MIN_PASSPHRASE_CHARS} characters`
    : undefined;

const KEY_BYTES = 32;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

const derive = (passphrase: string, salt: Buffer): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(
      passphrase.normalize('NFC'),
      salt,
      KEY_BYTES,
      SCRYPT,
      (error, key) => {
        if (error === null) resolve(key);
        else reject(error);
      },
    );
  });

/** The passphrase as the server holds it: never the passphrase itself. */
export interface PassphraseKey {
  /** True when the input is the passphrase (scrypt of the input, compared in constant time). */
  readonly matches: (input: string) => Promise<boolean>;
  /**
   * What every credential is bound to: an HMAC under the scrypt key, so a different passphrase gives a different
   * fingerprint and one in `auth.json` costs a guesser a scrypt per guess.
   */
  readonly fingerprint: string;
}

/** Derives the {@link PassphraseKey} from the passphrase and the salt kept in `auth.json`. */
export const derivePassphraseKey = async (
  passphrase: string,
  salt: Buffer,
): Promise<PassphraseKey> => {
  const key = await derive(passphrase, salt);
  return {
    matches: async (input) => timingSafeEqual(await derive(input, salt), key),
    fingerprint: createHmac('sha256', key)
      .update('changebook credentials v1')
      .digest('hex'),
  };
};
