import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { testApp } from '../../test-app.spec-support.js';

const INDEX = '<!doctype html><app-root></app-root>';
const backend = testApp();

describe('serving the web', () => {
  let web: string;
  beforeEach(async () => {
    web = await mkdtemp(join(tmpdir(), 'changebook-web-'));
    await mkdir(join(web, 'media'));
    await writeFile(join(web, 'index.html'), INDEX);
    await writeFile(join(web, 'main-AB12CD34.js'), 'console.log(1)');
    await writeFile(join(web, 'media', 'logo.svg'), '<svg/>');
  });
  afterEach(async () => {
    await rm(web, { recursive: true, force: true });
  });

  it('answers the index for / and deep links, with the CSP, without a credential', async () => {
    const app = await backend.start({ config: { webDir: web } });
    for (const url of [
      '/',
      '/c/hello-name/v/2',
      '/..%2F..%2Fetc%2Fpasswd',
      '/media/../../package.json',
    ]) {
      const page = await app.request('GET', url, { as: 'none' });
      expect(page.status).toBe(200);
      expect(page.raw.toString()).toBe(INDEX);
      expect(page.headers['content-type']).toMatch(/^text\/html/);
      expect(page.headers['cache-control']).toBe('no-cache');
      expect(page.headers['content-security-policy']).toContain(
        "frame-ancestors 'none'",
      );
      expect(page.headers['referrer-policy']).toBe('no-referrer');
    }
  });

  it('serves files by exact name, hashed ones immutable, and keeps /api answering the API', async () => {
    const app = await backend.start({ config: { webDir: web } });
    const script = await app.request('GET', '/main-AB12CD34.js', {
      as: 'none',
    });
    expect(script.raw.toString()).toBe('console.log(1)');
    expect(script.headers['content-type']).toMatch(/^text\/javascript/);
    expect(script.headers['cache-control']).toContain('immutable');
    const logo = await app.request('GET', '/media/logo.svg', { as: 'none' });
    expect(logo.headers['content-type']).toBe('image/svg+xml');
    expect(logo.headers['cache-control']).toBe('no-cache');
    const unknown = await app.request('GET', '/api/nothing', { as: 'none' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('not-found');
    expect(
      (await app.request('GET', '/api/bundles', { as: 'none' })).status,
    ).toBe(401);
    expect(
      (await app.request('GET', '/api/health', { as: 'none' })).status,
    ).toBe(200);
  });
});
