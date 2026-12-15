import { createRateLimiter, LOGIN_LIMITS } from './rate-limit.js';

const MINUTE = 60_000;

describe('the login rate limit', () => {
  it('blocks an address after 5 wrong passphrases in 15 minutes, until the oldest ages out', () => {
    const limiter = createRateLimiter();
    for (let i = 0; i < 5; i++) {
      expect(limiter.blockedFor('10.0.0.1', i * MINUTE)).toBeUndefined();
      limiter.recordFailure('10.0.0.1', i * MINUTE);
    }
    expect(limiter.blockedFor('10.0.0.1', 5 * MINUTE)).toBe(10 * 60);
    expect(limiter.blockedFor('10.0.0.2', 5 * MINUTE)).toBeUndefined();
    expect(limiter.blockedFor('10.0.0.1', 15 * MINUTE)).toBeUndefined();
  });

  it('locks every address for 15 minutes after 50 wrong passphrases in an hour', () => {
    const limiter = createRateLimiter();
    for (let i = 0; i < LOGIN_LIMITS.global; i++)
      limiter.recordFailure(`10.0.${i}.1`, i * 1000);
    const last = (LOGIN_LIMITS.global - 1) * 1000;
    expect(limiter.blockedFor('192.168.1.9', last + 1000)).toBe(15 * 60 - 1);
    expect(
      limiter.blockedFor('192.168.1.9', last + 15 * MINUTE),
    ).toBeUndefined();
  });

  it('takes back an attempt that turned out right', () => {
    const limiter = createRateLimiter();
    for (let i = 0; i < 5; i++) limiter.recordFailure('10.0.0.1', i);
    limiter.forgive('10.0.0.1', 4);
    expect(limiter.blockedFor('10.0.0.1', 5)).toBeUndefined();
  });
});
