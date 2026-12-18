import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { beforeEach, test } from 'node:test';

import { loadConfig } from '../src/config.ts';
import { reset } from '../src/rate-limit.ts';
import { route } from '../src/router.ts';

const config = loadConfig({ API_KEYS: 'k1:team-blue,k2:team-blue', RATE_LIMIT: '3', RATE_WINDOW_MS: '60000' });
const req = (url: string, ip: string, key?: string) =>
  ({
    method: 'GET',
    url,
    headers: key ? { authorization: `Bearer ${key}` } : {},
    socket: { remoteAddress: ip },
  }) as unknown as IncomingMessage;
const status = (url: string, ip: string, key?: string, now = t0) => route(req(url, ip, key), undefined, config, now).status;

const t0 = 1_000_000;

beforeEach(reset);

test('the limit and the window come from the environment, 100 per minute by default', () => {
  assert.deepEqual(loadConfig({}).rateLimit, { limit: 100, windowMs: 60_000 });
  assert.deepEqual(config.rateLimit, { limit: 3, windowMs: 60_000 });
  assert.throws(() => loadConfig({ RATE_LIMIT: 'lots' }), /RATE_LIMIT/);
  assert.throws(() => loadConfig({ RATE_WINDOW_MS: '0' }), /RATE_WINDOW_MS/);
});

test('a key gets the limit per window, then 429 with Retry-After', () => {
  for (let i = 0; i < 3; i++) assert.equal(status('/v1/entries', '10.0.0.1', 'k1'), 200);
  const refused = route(req('/v1/entries', '10.0.0.1', 'k1'), undefined, config, t0 + 15_000);
  assert.equal(refused.status, 429);
  assert.deepEqual(refused.headers, { 'retry-after': '45' });
});

test('the limit is per API key, wherever the requests come from', () => {
  for (let i = 0; i < 3; i++) status('/v1/entries', `10.0.0.${i}`, 'k1');
  assert.equal(status('/v1/entries', '10.0.0.9', 'k1'), 429);
  assert.equal(status('/v1/entries', '10.0.0.9', 'k2'), 200);
});

test('keys behind one address do not share a limit', () => {
  for (let i = 0; i < 3; i++) status('/v1/entries', '10.0.0.1', 'k1');
  assert.equal(status('/v1/entries', '10.0.0.1', 'k1'), 429);
  assert.equal(status('/v1/entries', '10.0.0.1', 'k2'), 200);
});

test('without a known key the limit is per IP address, whatever key is guessed', () => {
  for (let i = 0; i < 3; i++) assert.equal(status('/v1/entries', '10.0.0.1', `guess-${i}`), 401);
  assert.equal(status('/v1/entries', '10.0.0.1'), 429);
  assert.equal(status('/v1/entries', '10.0.0.2'), 401);
});

test('a new window starts after the configured window', () => {
  for (let i = 0; i < 3; i++) status('/v1/entries', '10.0.0.1', 'k1');
  assert.equal(status('/v1/entries', '10.0.0.1', 'k1', t0 + 59_999), 429);
  assert.equal(status('/v1/entries', '10.0.0.1', 'k1', t0 + 60_000), 200);
});

test('/health is not limited', () => {
  for (let i = 0; i <= 3; i++) assert.equal(status('/health', '10.0.0.1'), 200);
});
