/** Settings from the environment, read once at start. */
export interface Config {
  readonly port: number;
  readonly apiKeys: ReadonlyMap<string, string>;
}

/** Reads `PORT` and `API_KEYS` (`key:account,key:account`). */
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => ({
  port: Number(env.PORT ?? 8080),
  apiKeys: new Map(
    (env.API_KEYS ?? '')
      .split(',')
      .filter(Boolean)
      .map((pair) => pair.split(':') as [string, string]),
  ),
});
