# timesheet-api

A small HTTP API to track hours on projects. Sample project, invented for a demo.

- `GET /health` is open.
- Everything under `/v1` needs an API key in `Authorization: Bearer <key>`.
- Everything under `/v1` allows 100 requests per minute per client IP; beyond that it answers `429` with `Retry-After`.

```bash
npm start      # PORT=8080
npm test
```
