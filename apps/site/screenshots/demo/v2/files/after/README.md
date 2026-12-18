# timesheet-api

A small HTTP API to track hours on projects. Sample project, invented for a demo.

- `GET /health` is open.
- Everything under `/v1` needs an API key in `Authorization: Bearer <key>`.
- Everything under `/v1` allows 100 requests per minute per API key (per IP address for requests without a known key);
  beyond that it answers `429` with `Retry-After`. Set `RATE_LIMIT` and `RATE_WINDOW_MS` to change it.

```bash
npm start      # PORT=8080, RATE_LIMIT=100, RATE_WINDOW_MS=60000
npm test
```
