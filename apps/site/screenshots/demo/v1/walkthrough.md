# Rate limit /v1 per client IP

Nothing stopped a client from calling `/v1` as fast as it liked, whether a buggy sync loop or someone guessing API keys. Now each client IP gets 100 requests per minute under `/v1`; the 101st is answered with `429 Too Many Requests` and a `Retry-After` header. `/health` is untouched.

```mermaid
flowchart LR
  req[request] --> path{under /v1?}
  path -- no --> handler[route and run handler]
  path -- yes --> hit[count it for the client IP]
  hit -- over 100 this minute --> refuse[429 with Retry-After]
  hit -- within budget --> auth[check API key]
  auth --> handler
  click hit "patch:src/rate-limit.ts#L29-L41"
  click refuse "patch:src/router.ts#L34-L43"
  click auth "code:src/router.ts#L46-L49"
```

## First a counter per client, in its own module

[The rate-limit module](patch:src/rate-limit.ts#L1-L47) keeps the budget as two constants, [`WINDOW_MS` and `LIMIT`](patch:src/rate-limit.ts#L1-L5), so the one-minute window lives in exactly one place.

[`hit`](patch:src/rate-limit.ts#L29-L41) uses a **fixed window that starts with the client's first request**: up to 100 requests are counted, then refused until 60 s after that first one. I chose it over a sliding window or a token bucket because it is a few lines, needs one small record per client, and gives an exact `Retry-After`. The price: a client can make up to 200 requests in a short span across a window boundary. For a guard against floods that seemed acceptable; say so if you want it strict.

The state is an in-memory `Map`, so the limit is **per process**: with several instances behind a load balancer each one counts on its own. [`sweep`](patch:src/rate-limit.ts#L18-L23) drops ended windows at most once a minute, so the map does not grow with every IP ever seen.

## Then the router checks it before anything else under /v1

[The check in `route`](patch:src/router.ts#L34-L43) runs for every path under `/v1/`, **before** the route lookup and the API key check. That is on purpose: requests with a wrong key, or to a `/v1` path that does not exist, count too, so the limit also slows down key guessing. The key is `req.socket.remoteAddress`, as asked.

`route` gained an optional `now` argument (default `Date.now()`), only so the tests can move the clock.

## A reply can carry headers now

`Reply` had only a status and a body, so it got optional [`headers`](patch:src/router.ts#L20), and [the server](patch:src/server.ts#L13) spreads them into `writeHead`. `content-type` is written last, so a handler cannot accidentally drop it. `Retry-After` is the number of seconds until the client's window ends, rounded up.

The [README](patch:README.md#L7) says the same in one line.

## Points to look at critically

- **Behind a proxy or load balancer, every request has the proxy's IP**, so all clients would share one budget of 100 ([the key](patch:src/router.ts#L34-L43)). Reading `X-Forwarded-For` is safe only when the proxy is trusted and sets it; I kept `remoteAddress` as asked.
- **Per process, [in memory](patch:src/rate-limit.ts#L15-L16)**: a restart resets all counts, and several instances each allow 100.
- **Burst at the window edge**: up to 200 requests in a short span, as said above.

## How it was verified

[The new tests](patch:test/rate-limit.test.ts#L1-L43) drive `route` with a fixed clock and cover:

- 100 requests pass, the 101st gets `429` with `Retry-After: 45` when 15 s of the window have passed;
- a second IP keeps its own budget while the first is refused;
- the window resets exactly at `WINDOW_MS`;
- requests with an unknown key count against the limit;
- `/health` is never limited.

`npm test`: 8 tests, all pass (the 3 existing ones unchanged).
