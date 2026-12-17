import { Logger } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';

import type { TokenInfo } from '@changebook/format/contract';
import { err, ok, messageOf, type Result } from '@changebook/format';

import type { AuthConfig } from './auth.config.js';
import { OWNER, type Caller } from './caller.js';
import {
  authFilePath,
  credentialId,
  hashSecret,
  LAST_USED_STEP_MS,
  newLoginCode,
  newSecret,
  readAuthFile,
  usable,
  writeAuthFile,
  type AuthFile,
  type Credential,
} from './credentials.js';
import {
  derivePassphraseKey,
  passphraseProblem,
  type PassphraseKey,
} from './passphrase.js';
import { createRateLimiter, type RateLimiter } from './rate-limit.js';

/** Why a passphrase exchange was refused. */
export type ExchangeRefusal =
  | { readonly code: 'wrong-passphrase' }
  | { readonly code: 'rate-limited'; readonly retryAfter: number };

/** How long a one-time login code may be exchanged (add-agent-portability D3). */
export const LOGIN_CODE_TTL_MS = 60_000;

/** A one-time login code just made: its value (shown this once) and when it ends. */
export interface IssuedLoginCode {
  readonly code: string;
  readonly expiresAt: string;
}

/** A credential just made: its record and its secret (shown this once). */
export interface Issued {
  readonly credential: Credential;
  readonly secret: string;
}

const callerOfCredential = (credential: Credential): Caller =>
  credential.kind === 'session'
    ? {
        credentialId: credential.id,
        kind: 'session',
        name: OWNER,
        author: { name: OWNER, kind: 'person' },
      }
    : {
        credentialId: credential.id,
        kind: 'token',
        name: credential.name,
        author: { name: credential.name, kind: 'agent' },
      };

/**
 * Sessions and agent tokens (add-api D5): the passphrase exchange with its rate limit, the credentials in
 * `auth.json` (hashes only, bound to the passphrase's fingerprint), their use and their end.
 */
export class AuthService {
  readonly #log = new Logger('Auth');
  readonly #path: string;
  readonly #now: () => number;
  readonly #delayMs: number;
  readonly #limiter: RateLimiter = createRateLimiter();
  /** The open login codes: the hash of each code and when it ends. In memory only; a restart drops them. */
  readonly #codes = new Map<string, number>();
  #file: AuthFile;
  #writing: Promise<void> = Promise.resolve();

  private constructor(
    config: AuthConfig,
    file: AuthFile,
    private readonly key: PassphraseKey,
  ) {
    this.#path = authFilePath(config.dataDir);
    this.#now = config.now ?? Date.now;
    this.#delayMs = config.wrongPassphraseDelayMs ?? 500;
    this.#file = file;
  }

  /** Loads `auth.json`, derives the passphrase's key and drops credentials no longer usable. */
  static async open(config: AuthConfig): Promise<AuthService> {
    const problem = passphraseProblem(config.passphrase);
    if (problem !== undefined) throw new Error(problem);
    const path = authFilePath(config.dataDir);
    const file = await readAuthFile(path);
    const key = await derivePassphraseKey(
      config.passphrase,
      Buffer.from(file.salt, 'base64url'),
    );
    const service = new AuthService(config, file, key);
    const now = service.#now();
    service.#file = {
      ...file,
      credentials: file.credentials.filter((c) =>
        usable(c, key.fingerprint, now),
      ),
    };
    await service.#save();
    return service;
  }

  /** Exchanges the passphrase for a web session. */
  login(
    passphrase: string,
    address: string,
  ): Promise<Result<Issued, ExchangeRefusal>> {
    return this.#exchange(passphrase, address, 'session', OWNER);
  }

  /**
   * A one-time code that logs a browser in (`changebook open`): 32 random bytes, valid for a minute (or `ttlMs`:
   * the start-up link of `changebook serve`) and for one use, kept only as its hash and only in memory.
   */
  issueLoginCode(ttlMs: number = LOGIN_CODE_TTL_MS): IssuedLoginCode {
    if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0)
      throw new Error(`a login code must live a positive time, not ${ttlMs}`);
    const now = this.#now();
    this.#dropExpiredCodes(now);
    const code = newLoginCode();
    const expiresAt = now + ttlMs;
    this.#codes.set(hashSecret(code), expiresAt);
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }

  /**
   * Exchanges a login code for a web session. A used, expired or unknown code is refused like a wrong passphrase,
   * and counts against the same rate limit.
   */
  async loginWithCode(
    code: string,
    address: string,
  ): Promise<Result<Issued, ExchangeRefusal>> {
    const refusal = await this.#limited(address, () => {
      this.#dropExpiredCodes(this.#now());
      const hash = hashSecret(code);
      const known = this.#codes.delete(hash);
      return Promise.resolve(known);
    });
    return refusal === undefined ? this.#issue('session', OWNER) : err(refusal);
  }

  /** Exchanges the passphrase for a named agent token. */
  createToken(
    passphrase: string,
    name: string,
    address: string,
  ): Promise<Result<Issued, ExchangeRefusal>> {
    return this.#exchange(passphrase, address, 'token', name);
  }

  /** The caller of a secret of the given kind; undefined when it is unknown, expired or from another passphrase. */
  authenticate(secret: string, kind: Credential['kind']): Caller | undefined {
    const hash = hashSecret(secret);
    const now = this.#now();
    const credential = this.#file.credentials.find(
      (c) => c.hash === hash && c.kind === kind,
    );
    if (
      credential === undefined ||
      !usable(credential, this.key.fingerprint, now)
    )
      return undefined;
    if (now - Date.parse(credential.lastUsedAt) >= LAST_USED_STEP_MS)
      void this.#change((credentials) =>
        credentials.map((c) =>
          c.id === credential.id
            ? { ...c, lastUsedAt: new Date(now).toISOString() }
            : c,
        ),
      ).catch(() => undefined); // logged in #save; the request goes on
    return callerOfCredential(credential);
  }

  /** True while the credential exists and may be used (open event streams check it). */
  stillValid(id: string): boolean {
    const credential = this.#file.credentials.find((c) => c.id === id);
    return (
      credential !== undefined &&
      usable(credential, this.key.fingerprint, this.#now())
    );
  }

  /** Ends a session or revokes a token; false when there is no such credential (of that kind, if given). */
  async end(id: string, kind?: Credential['kind']): Promise<boolean> {
    const found = this.#file.credentials.some(
      (c) => c.id === id && (kind === undefined || c.kind === kind),
    );
    if (found) await this.#change((all) => all.filter((c) => c.id !== id));
    return found;
  }

  /** The agent tokens, without their values. */
  tokens(): readonly TokenInfo[] {
    return this.#file.credentials
      .filter((c) => c.kind === 'token')
      .map((c) => ({
        id: c.id,
        name: c.name,
        createdAt: c.createdAt,
        lastUsedAt: c.lastUsedAt,
      }));
  }

  async #exchange(
    passphrase: string,
    address: string,
    kind: Credential['kind'],
    name: string,
  ): Promise<Result<Issued, ExchangeRefusal>> {
    const refusal = await this.#limited(address, () =>
      this.key.matches(passphrase),
    );
    return refusal === undefined ? this.#issue(kind, name) : err(refusal);
  }

  /**
   * Runs a check of a secret under the login rate limit: the attempt is recorded as wrong before the check (so
   * parallel guesses count at once) and forgiven when it passes; a failed check waits before its answer.
   */
  async #limited(
    address: string,
    check: () => Promise<boolean>,
  ): Promise<ExchangeRefusal | undefined> {
    const attemptAt = this.#now();
    const blocked = this.#limiter.blockedFor(address, attemptAt);
    if (blocked !== undefined)
      return { code: 'rate-limited', retryAfter: blocked };
    this.#limiter.recordFailure(address, attemptAt);
    if (!(await check())) {
      await sleep(this.#delayMs);
      return { code: 'wrong-passphrase' };
    }
    this.#limiter.forgive(address, attemptAt);
    return undefined;
  }

  #dropExpiredCodes(now: number): void {
    for (const [hash, expiresAt] of this.#codes)
      if (now >= expiresAt) this.#codes.delete(hash);
  }

  async #issue(
    kind: Credential['kind'],
    name: string,
  ): Promise<Result<Issued, ExchangeRefusal>> {
    const secret = newSecret(kind);
    const at = new Date(this.#now()).toISOString();
    const credential: Credential = {
      id: credentialId(kind),
      kind,
      name,
      hash: hashSecret(secret),
      fingerprint: this.key.fingerprint,
      createdAt: at,
      lastUsedAt: at,
    };
    await this.#change((all) => [...all, credential]);
    return ok({ credential, secret });
  }

  /**
   * Waits for the writes of `auth.json` still running (a last use is written without the request waiting for it), so
   * closing the server neither loses one nor leaves its temporary file behind.
   */
  async onModuleDestroy(): Promise<void> {
    await this.#writing.catch(() => undefined);
  }

  /** Changes the credentials and writes `auth.json`, one write after the other. */
  #change(
    change: (credentials: readonly Credential[]) => readonly Credential[],
  ): Promise<void> {
    this.#file = {
      ...this.#file,
      credentials: [...change(this.#file.credentials)],
    };
    return this.#save();
  }

  #save(): Promise<void> {
    const file = this.#file;
    this.#writing = this.#writing
      .catch(() => undefined)
      .then(() => writeAuthFile(this.#path, file))
      .catch((error: unknown) => {
        this.#log.error(`cannot write auth.json: ${messageOf(error)}`);
        throw error;
      });
    return this.#writing;
  }
}
