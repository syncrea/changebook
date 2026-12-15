const MINUTE = 60_000;

/** The rules of the login limit (add-api D5). */
export const LOGIN_LIMITS = {
  /** Wrong passphrases one address may send within {@link LOGIN_LIMITS.addressWindowMs}. */
  perAddress: 5,
  addressWindowMs: 15 * MINUTE,
  /** Wrong passphrases from all addresses within {@link LOGIN_LIMITS.globalWindowMs} that lock everyone out. */
  global: 50,
  globalWindowMs: 60 * MINUTE,
  /** How long everyone is locked out then. */
  globalLockMs: 15 * MINUTE,
} as const;

/** Counts wrong passphrases per address and over all of them, in memory (a restart resets it). */
export interface RateLimiter {
  /** Seconds until the address may try again; undefined when it may now. */
  readonly blockedFor: (address: string, now: number) => number | undefined;
  /**
   * Records an attempt from the address as wrong. Attempts are recorded before the (slow) check, so parallel
   * guesses count at once; a right one is taken back with {@link RateLimiter.forgive}.
   */
  readonly recordFailure: (address: string, now: number) => void;
  /** Takes back the attempt recorded at `at` (the passphrase was right). */
  readonly forgive: (address: string, at: number) => void;
}

/** A {@link RateLimiter} with the rules of {@link LOGIN_LIMITS}. */
export const createRateLimiter = (limits = LOGIN_LIMITS): RateLimiter => {
  const perAddress = new Map<string, number[]>();
  let all: number[] = [];
  let lockedUntil = 0;
  const recent = (times: readonly number[], now: number, window: number) =>
    times.filter((t) => now - t < window);
  const seconds = (ms: number): number => Math.max(1, Math.ceil(ms / 1000));
  return {
    blockedFor: (address, now) => {
      if (now < lockedUntil) return seconds(lockedUntil - now);
      const times = recent(
        perAddress.get(address) ?? [],
        now,
        limits.addressWindowMs,
      );
      const oldest = times[0];
      return times.length >= limits.perAddress && oldest !== undefined
        ? seconds(oldest + limits.addressWindowMs - now)
        : undefined;
    },
    recordFailure: (address, now) => {
      for (const [key, times] of perAddress) {
        const kept = recent(times, now, limits.addressWindowMs);
        if (kept.length === 0) perAddress.delete(key);
        else perAddress.set(key, kept);
      }
      perAddress.set(address, [...(perAddress.get(address) ?? []), now]);
      all = [...recent(all, now, limits.globalWindowMs), now];
      if (all.length >= limits.global) {
        lockedUntil = now + limits.globalLockMs;
        all = [];
      }
    },
    forgive: (address, at) => {
      const without = (times: readonly number[]): number[] => {
        const index = times.indexOf(at);
        return index === -1
          ? [...times]
          : [...times.slice(0, index), ...times.slice(index + 1)];
      };
      perAddress.set(address, without(perAddress.get(address) ?? []));
      all = without(all);
    },
  };
};
