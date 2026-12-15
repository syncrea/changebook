/** What the auth part needs to know (from the environment in `main.ts`, set directly in specs). */
export interface AuthConfig {
  /** The data folder; `auth.json` lives in it. */
  readonly dataDir: string;
  /** The passphrase; at least 12 characters. Held in memory only as its scrypt key. */
  readonly passphrase: string;
  /** Read the scheme and the client's address from `X-Forwarded-Proto` and `X-Forwarded-For`. */
  readonly trustProxy?: boolean;
  /** The clock (specs move it). */
  readonly now?: () => number;
  /** How long a wrong passphrase waits before its answer (500 ms; specs shorten it). */
  readonly wrongPassphraseDelayMs?: number;
}

/** The injection token of the {@link AuthConfig}. */
export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

/** What specs tune of the auth part beyond the server's configuration. */
export type AuthTuning = Pick<AuthConfig, 'now' | 'wrongPassphraseDelayMs'>;
