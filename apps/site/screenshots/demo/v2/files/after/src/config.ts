/** Settings from the environment, read once at start. */
export interface Config {
  readonly port: number;
  readonly apiKeys: ReadonlyMap<string, string>;
  readonly rateLimit: RateLimit;
}

/** How many requests one client may make under `/v1` per window. */
export interface RateLimit {
  readonly limit: number;
  readonly windowMs: number;
}

/** A positive whole number from the environment, or `fallback` when unset; refuses anything else at start. */
const positiveInt = (env: NodeJS.ProcessEnv, name: string, fallback: number): number => {
  const value = Number(env[name] ?? fallback);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number, got ${env[name]}`);
  return value;
};

/**
 * Reads `PORT`, `API_KEYS` (`key:account,key:account`), `RATE_LIMIT` (requests per window, default 100)
 * and `RATE_WINDOW_MS` (default 60000, one minute).
 */
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => ({
  port: Number(env.PORT ?? 8080),
  apiKeys: new Map(
    (env.API_KEYS ?? '')
      .split(',')
      .filter(Boolean)
      .map((pair) => pair.split(':') as [string, string]),
  ),
  rateLimit: {
    limit: positiveInt(env, 'RATE_LIMIT', 100),
    windowMs: positiveInt(env, 'RATE_WINDOW_MS', 60_000),
  },
});
