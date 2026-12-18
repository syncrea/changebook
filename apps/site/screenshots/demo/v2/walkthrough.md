# Rate limit /v1 per API key

Nothing stopped a client from calling `/v1` as fast as it liked, whether a buggy sync loop or someone guessing API keys. Now each client gets 100 requests per minute under `/v1`, and the client is **the API key** the request carries; only a request without a known key is counted by its **IP address**. The 101st request in a window is answered with `429 Too Many Requests` and a `Retry-After` header. The limit and the window are configured with `RATE_LIMIT` and `RATE_WINDOW_MS`. `/health` is untouched.

```mermaid
flowchart LR
  req[request] --> path{under /v1?}
  path -- no --> handler[route and run handler]
  path -- yes --> client{known API key?}
  client -- yes --> hit[count it for the key]
  client -- no --> hitip[count it for the IP address]
  hit -- over the limit --> refuse[429 with Retry-After]
  hitip -- over the limit --> refuse
  hit -- within budget --> auth[check API key]
  hitip -- within budget --> auth
  auth --> handler
  click client "patch:src/router.ts#L31-L36"
  click hit "patch:src/rate-limit.ts#L21-L37"
  click hitip "patch:src/rate-limit.ts#L21-L37"
  click refuse "patch:src/router.ts#L41-L50"
  click auth "code:src/router.ts#L53-L56"
```

## First a counter per client, in its own module

[The rate-limit module](patch:src/rate-limit.ts#L1-L43) only counts; it does not know what a client is or where the numbers come from. [`hit`](patch:src/rate-limit.ts#L21-L37) takes a client string and the [limit and window](patch:src/config.ts#L8-L12) from the config.

It uses a **fixed window that starts with the client's first request**: up to `limit` requests are counted, then refused until `windowMs` after that first one. I chose it over a sliding window or a token bucket because it is a few lines, needs one small record per client, and gives an exact `Retry-After`. The price: a client can make up to twice the limit in a short span across a window boundary. For a guard against floods that seemed acceptable; say so if you want it strict.

The state is an in-memory `Map`, so the limit is **per process**: with several instances behind a load balancer each one counts on its own. [`sweep`](patch:src/rate-limit.ts#L14-L19) drops ended windows at most once per window, so the map does not grow with every client ever seen.

## The limit and the window come from the config

v1 had both as constants in the module; now [`loadConfig`](patch:src/config.ts#L33-L36) reads `RATE_LIMIT` (default 100) and `RATE_WINDOW_MS` (default 60000, one minute), next to `PORT` and `API_KEYS`.

[`positiveInt`](patch:src/config.ts#L14-L19) refuses anything but a positive whole number at start. Without it a typo such as `RATE_LIMIT=1OO` would become `NaN`, and `count >= NaN` is never true: the limit would be silently off.

## The client is the API key, the IP only without one

[`clientOf`](patch:src/router.ts#L31-L36) decides whom a request counts against:

- a request with a **known** API key counts against `key:<the key>`, wherever it comes from, so customers behind one office NAT keep separate budgets and one key cannot spread over many addresses;
- a request with **no key or an unknown one** counts against `ip:<remoteAddress>`. An unknown key is treated like no key on purpose: if every guessed key had its own budget, guessing keys would never be limited.

To read the key without resolving the account twice, the header parsing moved into [`keyOf`](patch:src/auth/api-key.ts#L5-L8); [`accountOf`](patch:src/auth/api-key.ts#L10-L12) uses it and behaves as before. Limiting per key, not per account, follows your wording; an account with two keys gets two budgets.

## Then the router checks it before anything else under /v1

[The check in `route`](patch:src/router.ts#L41-L50) runs for every path under `/v1/`, **before** the route lookup and the API key check, so requests with a wrong key, or to a `/v1` path that does not exist, count too.

`route` gained an optional `now` argument (default `Date.now()`), only so the tests can move the clock.

## A reply can carry headers now

`Reply` had only a status and a body, so it got optional [`headers`](patch:src/router.ts#L20), and [the server](patch:src/server.ts#L13) spreads them into `writeHead`. `content-type` is written last, so a handler cannot accidentally drop it. `Retry-After` is the number of seconds until the client's window ends, rounded up.

The [README](patch:README.md#L7-L8) documents the limit and [the two variables](patch:README.md#L11).

## Points to look at critically

- **Requests without a valid key behind a proxy** all share the proxy's IP ([the fallback](patch:src/router.ts#L36)). Keyed requests are no longer affected; for the rest, reading `X-Forwarded-For` is safe only behind a trusted proxy.
- **Per process, [in memory](patch:src/rate-limit.ts#L11-L12)**: a restart resets all counts, and several instances each allow the full limit.
- **Burst at the window edge**: up to twice the limit in a short span, as said above.

## How it was verified

[The tests](patch:test/rate-limit.test.ts#L1-L63) use a limit of 3 from the config and drive `route` with a fixed clock. They cover:

- the defaults (100 per 60000 ms), values from the environment, and a refused malformed value;
- the limit passes, the next request gets `429` with `Retry-After: 45` when 15 s of the window have passed;
- one key is limited across many IP addresses, while a second key keeps its own budget;
- two keys from one IP address do not share a budget;
- without a known key the limit is per IP, whatever key is guessed;
- the window resets exactly at the configured length;
- `/health` is never limited.

`npm test`: 10 tests, all pass (the 3 existing ones unchanged).
