import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { beforeEach, test } from 'node:test';

import { loadConfig } from '../src/config.ts';
import { LIMIT, WINDOW_MS, reset } from '../src/rate-limit.ts';
import { route } from '../src/router.ts';

const config = loadConfig({ API_KEYS: 'k1:team-blue' });
const req = (url: string, ip: string, key = 'k1') =>
  ({ method: 'GET', url, headers: { authorization: `Bearer ${key}` }, socket: { remoteAddress: ip } }) as unknown as IncomingMessage;

const t0 = 1_000_000;

beforeEach(reset);

test('a client gets LIMIT requests per window, then 429 with Retry-After', () => {
  for (let i = 0; i < LIMIT; i++) assert.equal(route(req('/v1/entries', '10.0.0.1'), undefined, config, t0).status, 200);
  const refused = route(req('/v1/entries', '10.0.0.1'), undefined, config, t0 + 15_000);
  assert.equal(refused.status, 429);
  assert.deepEqual(refused.headers, { 'retry-after': '45' });
});

test('the limit is per IP address', () => {
  for (let i = 0; i < LIMIT; i++) route(req('/v1/entries', '10.0.0.1'), undefined, config, t0);
  assert.equal(route(req('/v1/entries', '10.0.0.1'), undefined, config, t0).status, 429);
  assert.equal(route(req('/v1/entries', '10.0.0.2'), undefined, config, t0).status, 200);
});

test('a new window starts after WINDOW_MS', () => {
  for (let i = 0; i < LIMIT; i++) route(req('/v1/entries', '10.0.0.1'), undefined, config, t0);
  assert.equal(route(req('/v1/entries', '10.0.0.1'), undefined, config, t0 + WINDOW_MS - 1).status, 429);
  assert.equal(route(req('/v1/entries', '10.0.0.1'), undefined, config, t0 + WINDOW_MS).status, 200);
});

test('requests without a valid key count too', () => {
  for (let i = 0; i < LIMIT; i++) assert.equal(route(req('/v1/entries', '10.0.0.1', 'nope'), undefined, config, t0).status, 401);
  assert.equal(route(req('/v1/entries', '10.0.0.1', 'nope'), undefined, config, t0).status, 429);
});

test('/health is not limited', () => {
  for (let i = 0; i <= LIMIT; i++) assert.equal(route(req('/health', '10.0.0.1'), undefined, config, t0).status, 200);
});
